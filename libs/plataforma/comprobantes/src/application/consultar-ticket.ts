import type { Clock, DomainEvent, EventPublisher, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { SolicitudBaja } from '../domain/baja/solicitud-baja.js';
import { respuestaFinalDe, type RespuestaFinal } from '../domain/comprobante/respuesta-comprobante.js';
import { ESTADO_INICIAL_COMPROBANTE } from '../domain/comprobante/tipo-comprobante.js';
import type { EnvioAsincrono } from '../domain/envio-asincrono.js';
import { fueAceptado, type RespuestaPse } from '../domain/respuesta-pse.js';
import type { ResumenDiario } from '../domain/resumen/resumen-diario.js';
import {
  entidadArchivoDe,
  guardarDocumento,
  releerDocumento,
  solicitudesDelDocumento,
  versionesLeidas,
  type RepositoriosDocumentoAsincrono,
} from './documento-asincrono.js';
import type { ArchivosCpe } from './ports/archivos-cpe.js';
import type { TrabajoResumenFe } from './ports/cola-resumenes-fe.js';
import type { EmpresaEmisoraPort } from './ports/empresa-emisora.port.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import { PrepararEnvio, type DependenciasPreparacionEnvio, type EnvioVariosPreparado } from './preparar-envio.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export const EVENTOS_LOG_TICKET = {
  resultado: 'fe.resumen.ticket_resultado',
  /** Advertencia: sin respuesta final; el siguiente barrido vuelve a consultar. */
  sinRespuesta: 'fe.resumen.ticket_sin_respuesta',
} as const;

export interface DependenciasConsultarTicket extends DependenciasPreparacionEnvio, RepositoriosDocumentoAsincrono {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  publicador: EventPublisher;
  empresas: EmpresaEmisoraPort;
  comprobantes: Pick<RepositorioComprobantes, 'porId' | 'actualizarRespuesta' | 'actualizarAnulacion'>;
  archivos: Pick<ArchivosCpe, 'guardarCdrAsincrono'>;
  informar: Registrar;
  avisar: Registrar;
}

interface ConsultaLista {
  documento: EnvioAsincrono;
  envio: EnvioVariosPreparado;
  ruc: string;
}

/** La respuesta final al ticket y el CDR ya guardado en ARC. */
interface RespuestaTicket {
  final: RespuestaFinal;
  cdrArchivoId: string | null;
}

/**
 * Spec 55: consulta el ticket de un RC o RA ENVIADO (`getStatus`), guarda el CDR en ARC y, en una transacción, aplica el
 * resultado: resumen aceptado → cada ADICIONAR ACEPTADO (`cpe.aceptado`) con el CDR del resumen y cada ANULAR ANULADO
 * (`cpe.anulado`); baja aceptada → ANULADO; rechazo → las bajas rechazadas (`fe.baja.rechazada`) y los comprobantes
 * del resumen siguen PENDIENTE_ENVIO (TR-CA-147). EN_PROCESO o un error dejan el documento ENVIADO para el barrido.
 */
export class ConsultarTicket {
  private readonly preparacion: PrepararEnvio;

  constructor(private readonly dependencias: DependenciasConsultarTicket) {
    this.preparacion = new PrepararEnvio(dependencias);
  }

  ejecutar(trabajo: TrabajoResumenFe): Promise<void> {
    return this.dependencias.contexto.run({ tenantId: trabajo.tenantId }, () => this.procesar(trabajo));
  }

  /** Dentro del contexto del tenant (barrido). */
  async procesar(trabajo: TrabajoResumenFe): Promise<void> {
    const lista = await this.dependencias.unidadDeTrabajo.run(() => this.preparar(trabajo));
    if (lista === null) return;
    const { documento, envio, ruc } = lista;
    const ticket = documento.datos.ticket ?? '';
    const respuesta = await envio.adaptador.consultarTicket(envio.credenciales, { ruc, ticket });
    const final = respuestaFinalDe(respuesta);
    this.informar(documento, respuesta, final !== null);
    if (final === null) return;
    const cdrArchivoId = await this.guardarCdr(trabajo, ruc, documento, respuesta);
    await this.dependencias.unidadDeTrabajo.run(() => this.aplicar(trabajo, { final, cdrArchivoId }));
  }

  private async preparar(trabajo: TrabajoResumenFe): Promise<ConsultaLista | null> {
    const documento = await releerDocumento(this.dependencias, trabajo);
    if (documento?.datos.estado !== 'ENVIADO') return null;
    const { emisorId, empresaId } = documento.datos;
    const preparacion = await this.preparacion.prepararVarios(emisorId, []);
    if ('impedido' in preparacion) {
      this.dependencias.avisar(EVENTOS_LOG_TICKET.sinRespuesta, { documento: documento.datos.identificador, motivo: preparacion.impedido.motivo });
      return null;
    }
    const { ruc } = await this.dependencias.empresas.obtener(empresaId);
    return { documento, envio: preparacion.envio, ruc };
  }

  private async guardarCdr(trabajo: TrabajoResumenFe, ruc: string, documento: EnvioAsincrono, { cdr }: RespuestaPse): Promise<string | null> {
    if (!cdr) return null;
    const archivo = { entidad: entidadArchivoDe(trabajo), id: trabajo.documentoId, nombreArchivo: `${ruc}-${documento.datos.identificador}` };
    return this.dependencias.archivos.guardarCdrAsincrono(archivo, cdr);
  }

  /** Relee el documento: si otro trabajo ya aplicó la respuesta, no hace nada. */
  private async aplicar(trabajo: TrabajoResumenFe, respuesta: RespuestaTicket): Promise<void> {
    const documento = await releerDocumento(this.dependencias, trabajo);
    if (documento?.datos.estado !== 'ENVIADO') return;
    const solicitudes = await solicitudesDelDocumento(this.dependencias, trabajo);
    const versiones = versionesLeidas(documento, solicitudes);
    const ahora = this.dependencias.reloj.now();
    const aceptado = fueAceptado(respuesta.final.resultado);
    const { codigo, descripcion } = respuesta.final;
    documento.registrarRespuesta({ aceptado, codigo, descripcion, cdrArchivoId: respuesta.cdrArchivoId }, ahora);
    let eventosComprobantes: DomainEvent[] = [];
    if (aceptado) eventosComprobantes = await this.aplicarAceptacion(trabajo, documento, respuesta, solicitudes, ahora);
    else await this.rechazarSolicitudes(documento, solicitudes, ahora);
    await guardarDocumento(this.dependencias, trabajo, documento, solicitudes, versiones);
    await this.publicar([...documento.extraerEventos(), ...eventosComprobantes, ...solicitudes.flatMap((solicitud) => solicitud.extraerEventos())]);
  }

  /** Devuelve los eventos de los comprobantes, que se publican después del documento. */
  private async aplicarAceptacion(
    trabajo: TrabajoResumenFe,
    documento: EnvioAsincrono,
    respuesta: RespuestaTicket,
    solicitudes: SolicitudBaja[],
    ahora: Date,
  ): Promise<DomainEvent[]> {
    const eventos: DomainEvent[] = [];
    if (trabajo.clase === 'RESUMEN') {
      for (const item of (documento as ResumenDiario).items.filter(({ accion }) => accion === 'ADICIONAR')) {
        eventos.push(...(await this.aceptarComprobante(item.comprobanteId, respuesta, ahora)));
      }
    }
    for (const solicitud of solicitudes) {
      eventos.push(...(await this.anularComprobante(solicitud.datos.comprobanteId, ahora)));
      solicitud.aceptar();
    }
    return eventos;
  }

  /** El hash y el XML son los que se anotaron al enviar el resumen; el CDR es el del resumen. */
  private async aceptarComprobante(comprobanteId: string, { final, cdrArchivoId }: RespuestaTicket, ahora: Date): Promise<DomainEvent[]> {
    const comprobante = await this.dependencias.comprobantes.porId(comprobanteId);
    if (comprobante?.datos.estado !== ESTADO_INICIAL_COMPROBANTE) return [];
    const firma = comprobante.datos.firmaResumen;
    const versionLeida = comprobante.datos.version;
    comprobante.registrarRespuesta({ ...final, hash: firma?.hash ?? null }, { xmlArchivoId: firma?.xmlArchivoId ?? null, cdrArchivoId }, ahora);
    await this.dependencias.comprobantes.actualizarRespuesta(comprobante, versionLeida);
    return comprobante.extraerEventos();
  }

  private async anularComprobante(comprobanteId: string, ahora: Date): Promise<DomainEvent[]> {
    const comprobante = await this.dependencias.comprobantes.porId(comprobanteId);
    if (!comprobante) return [];
    const versionLeida = comprobante.datos.version;
    comprobante.anular(ahora);
    await this.dependencias.comprobantes.actualizarAnulacion(comprobante, versionLeida);
    return comprobante.extraerEventos();
  }

  /** El comprobante sigue aceptado: `fe.baja.rechazada` con el código de SUNAT. */
  private async rechazarSolicitudes(documento: EnvioAsincrono, solicitudes: SolicitudBaja[], ahora: Date): Promise<void> {
    const { identificador, codigoRespuesta, descripcionRespuesta } = documento.datos;
    for (const solicitud of solicitudes) {
      const comprobante = await this.dependencias.comprobantes.porId(solicitud.datos.comprobanteId);
      if (!comprobante) continue;
      solicitud.rechazar({ comprobante, identificador, codigo: codigoRespuesta, descripcion: descripcionRespuesta }, ahora);
    }
  }

  private async publicar(eventos: DomainEvent[]): Promise<void> {
    for (const evento of eventos) await this.dependencias.publicador.publish(evento);
  }

  /** TR-RNF-026: sin el CDR ni las credenciales. */
  private informar(documento: EnvioAsincrono, { resultado, codigo }: RespuestaPse, esFinal: boolean): void {
    const datos = { documento: documento.datos.identificador, resultado, codigo };
    if (esFinal) this.dependencias.informar(EVENTOS_LOG_TICKET.resultado, datos);
    else this.dependencias.avisar(EVENTOS_LOG_TICKET.sinRespuesta, datos);
  }
}
