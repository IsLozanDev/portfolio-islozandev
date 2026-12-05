import type { Clock, EventPublisher, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { SolicitudBaja } from '../domain/baja/solicitud-baja.js';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import type { DocumentoElectronico } from '../domain/documento-electronico.js';
import { CODIGO_PROVEEDOR_SIN_ENVIO_ASINCRONO, type EnvioAsincrono } from '../domain/envio-asincrono.js';
import { MOTIVOS_NO_ENVIO } from '../domain/envio/motivos-no-envio.js';
import type { FirmaComprobante, RespuestaEnvioAsincrono } from '../domain/respuesta-pse.js';
import { lineaResumenDe } from '../domain/resumen/item-resumen.js';
import type { ResumenDiario } from '../domain/resumen/resumen-diario.js';
import {
  entidadArchivoDe,
  guardarDocumento,
  releerDocumento,
  solicitudesDelDocumento,
  versionesLeidas,
  type RepositoriosDocumentoAsincrono,
  type VersionesLeidas,
} from './documento-asincrono.js';
import type { ArchivosCpe } from './ports/archivos-cpe.js';
import type { ColaResumenesFe, TrabajoResumenFe } from './ports/cola-resumenes-fe.js';
import type { DocumentoBaja, DocumentoResumen } from './ports/pse-ose.port.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import { PrepararEnvio, type DependenciasPreparacionEnvio, type EnvioVariosPreparado, type PreparacionEnvioVarios } from './preparar-envio.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export const EVENTOS_LOG_ENVIO_ASINCRONO = {
  resultado: 'fe.resumen.envio_resultado',
  /** Advertencia: la configuración del emisor impide el envío; el barrido lo vuelve a intentar. */
  impedido: 'fe.resumen.envio_impedido',
} as const;

export interface DependenciasEnvioAsincrono extends DependenciasPreparacionEnvio, RepositoriosDocumentoAsincrono {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  publicador: EventPublisher;
  comprobantes: Pick<RepositorioComprobantes, 'porId' | 'actualizarRespuesta'>;
  archivos: Pick<ArchivosCpe, 'guardarXml' | 'guardarXmlAsincrono'>;
  cola: Pick<ColaResumenesFe, 'encolarConsulta'>;
  informar: Registrar;
  avisar: Registrar;
}

/** Lo que se leyó en la primera transacción para llamar al proveedor fuera de ella. */
interface EnvioListo {
  documento: EnvioAsincrono;
  envio: EnvioVariosPreparado;
  llamar: () => Promise<RespuestaEnvioAsincrono>;
  documentoPse: DocumentoResumen | DocumentoBaja;
}

interface EnvioImpedido {
  documento: EnvioAsincrono;
  proveedor: string;
  motivo: string;
}

type Preparacion = { listo: EnvioListo } | { impedido: EnvioImpedido } | null;

/** Ids de ARC de lo que el proveedor firmó: el RC o RA y, en el resumen, el XML de cada comprobante ADICIONAR. */
interface ArchivosEnviados {
  xmlArchivoId: string | null;
  firmas: { firma: FirmaComprobante; xmlArchivoId: string | null }[];
}

const SIN_ARCHIVOS: ArchivosEnviados = { xmlArchivoId: null, firmas: [] };

function esRechazoDefinitivo({ resultado }: RespuestaEnvioAsincrono): boolean {
  return resultado === 'RECHAZADO' || resultado === 'NO_SOPORTADO';
}

/** El emisor del RC o RA: el de los documentos, que viene de la empresa. */
function emisorDe(documentos: ReadonlyMap<string, DocumentoElectronico>): DocumentoResumen['emisor'] {
  const [primero] = documentos.values();
  if (!primero) throw new Error('Un resumen o una baja lleva al menos un comprobante');
  return { ruc: primero.emisor.ruc, razonSocial: primero.emisor.razonSocial };
}

function documentoDe(documentos: ReadonlyMap<string, DocumentoElectronico>, comprobanteId: string): DocumentoElectronico {
  const documento = documentos.get(comprobanteId);
  if (!documento) throw new Error(`Falta el documento del comprobante ${comprobanteId}`);
  return documento;
}

/**
 * Spec 55: firma, envía por `sendSummary` y registra el ticket de un resumen (RC) o una comunicación de baja (RA) en
 * PENDIENTE. El RC o RA y el XML de cada boleta van a ARC. Con ticket encola la consulta a un minuto. Un rechazo
 * directo (o un proveedor sin el servicio) lo deja RECHAZADO; un error técnico, PENDIENTE para el siguiente barrido,
 * con el mismo identificador.
 */
export class EnviarDocumentoAsincrono {
  private readonly preparacion: PrepararEnvio;

  constructor(private readonly dependencias: DependenciasEnvioAsincrono) {
    this.preparacion = new PrepararEnvio(dependencias);
  }

  ejecutar(trabajo: TrabajoResumenFe): Promise<void> {
    return this.dependencias.contexto.run({ tenantId: trabajo.tenantId }, () => this.procesar(trabajo));
  }

  /** Dentro del contexto del tenant (barrido). */
  async procesar(trabajo: TrabajoResumenFe): Promise<void> {
    const preparacion = await this.dependencias.unidadDeTrabajo.run(() => this.preparar(trabajo));
    if (preparacion === null) return;
    if ('impedido' in preparacion) return this.registrarImpedido(trabajo, preparacion.impedido);
    const { listo } = preparacion;
    const respuesta = await listo.llamar();
    this.informarResultado(listo, respuesta);
    const archivos = respuesta.resultado === 'TICKET' ? await this.guardarArchivos(trabajo, listo, respuesta) : SIN_ARCHIVOS;
    await this.dependencias.unidadDeTrabajo.run(() => this.registrar(trabajo, respuesta, archivos));
    if (respuesta.resultado === 'TICKET') await this.dependencias.cola.encolarConsulta(trabajo);
  }

  private preparar(trabajo: TrabajoResumenFe): Promise<Preparacion> {
    return trabajo.clase === 'RESUMEN' ? this.prepararResumen(trabajo.documentoId) : this.prepararBaja(trabajo.documentoId);
  }

  private async prepararResumen(resumenId: string): Promise<Preparacion> {
    const resumen = await this.dependencias.resumenes.porId(resumenId);
    if (resumen?.datos.estado !== 'PENDIENTE') return null;
    const comprobantes = await this.comprobantesDe(resumen.items.map((item) => item.comprobanteId));
    return this.conPreparacion(resumen, await this.preparacion.prepararVarios(resumen.datos.emisorId, comprobantes), (envio) =>
      this.documentoResumen(resumen, comprobantes, envio),
    );
  }

  private async prepararBaja(comunicacionId: string): Promise<Preparacion> {
    const { bajas } = this.dependencias;
    const comunicacion = await bajas.comunicacionPorId(comunicacionId);
    if (comunicacion?.datos.estado !== 'PENDIENTE') return null;
    const solicitud = await bajas.solicitudDeComunicacion(comunicacionId);
    if (!solicitud) throw new Error('La comunicación de baja no tiene solicitud: se crean juntas');
    const comprobantes = await this.comprobantesDe([solicitud.datos.comprobanteId]);
    return this.conPreparacion(comunicacion, await this.preparacion.prepararVarios(comunicacion.datos.emisorId, comprobantes), (envio) =>
      this.documentoBaja(comunicacion, solicitud, envio),
    );
  }

  private conPreparacion(
    documento: EnvioAsincrono,
    preparacion: PreparacionEnvioVarios,
    armar: (envio: EnvioVariosPreparado) => { documentoPse: DocumentoResumen | DocumentoBaja; llamar: () => Promise<RespuestaEnvioAsincrono> },
  ): Preparacion {
    if ('impedido' in preparacion) return { impedido: { documento, ...preparacion.impedido } };
    return { listo: { documento, envio: preparacion.envio, ...armar(preparacion.envio) } };
  }

  private async comprobantesDe(ids: readonly string[]): Promise<Comprobante[]> {
    const comprobantes: Comprobante[] = [];
    for (const id of ids) {
      const comprobante = await this.dependencias.comprobantes.porId(id);
      if (!comprobante) throw new Error(`El ítem apunta a un comprobante que no existe: ${id}`);
      comprobantes.push(comprobante);
    }
    return comprobantes;
  }

  /** Solo se firman los ADICIONAR que aún no tienen su XML del resumen. */
  private documentoResumen(resumen: ResumenDiario, comprobantes: readonly Comprobante[], envio: EnvioVariosPreparado) {
    const { identificador, fechaEmision, fechaGeneracion } = resumen.datos;
    const sinFirma = new Set(comprobantes.filter((comprobante) => !comprobante.datos.firmaResumen).map((comprobante) => comprobante.id));
    const documentoPse: DocumentoResumen = {
      identificador,
      fechaEmision,
      fechaGeneracion,
      emisor: emisorDe(envio.documentos),
      lineas: resumen.items.map((item, indice) => lineaResumenDe(documentoDe(envio.documentos, item.comprobanteId), item.accion, indice + 1)),
      porFirmar: resumen.items
        .filter((item) => item.accion === 'ADICIONAR' && sinFirma.has(item.comprobanteId))
        .map((item) => ({ comprobanteId: item.comprobanteId, documento: documentoDe(envio.documentos, item.comprobanteId) })),
    };
    return { documentoPse, llamar: () => envio.adaptador.enviarResumen(envio.credenciales, documentoPse) };
  }

  private documentoBaja(comunicacion: EnvioAsincrono, solicitud: SolicitudBaja, envio: EnvioVariosPreparado) {
    const { identificador, fechaEmision, fechaGeneracion } = comunicacion.datos;
    const { tipo, serie, numero } = documentoDe(envio.documentos, solicitud.datos.comprobanteId);
    const documentoPse: DocumentoBaja = {
      identificador,
      fechaEmision,
      fechaGeneracion,
      emisor: emisorDe(envio.documentos),
      lineas: [{ numeroLinea: 1, tipo, serie, numero, motivo: solicitud.datos.motivo }],
    };
    return { documentoPse, llamar: () => envio.adaptador.enviarBaja(envio.credenciales, documentoPse) };
  }

  /** Fuera de la transacción: ARC sube con reintentos y, si falla, el id queda nulo y el estado se registra igual. */
  private async guardarArchivos(trabajo: TrabajoResumenFe, listo: EnvioListo, respuesta: RespuestaEnvioAsincrono): Promise<ArchivosEnviados> {
    const { archivos } = this.dependencias;
    const nombreArchivo = `${listo.documentoPse.emisor.ruc}-${listo.documentoPse.identificador}`;
    const archivo = { entidad: entidadArchivoDe(trabajo), id: trabajo.documentoId, nombreArchivo };
    const xmlArchivoId = respuesta.xmlFirmado ? await archivos.guardarXmlAsincrono(archivo, respuesta.xmlFirmado) : null;
    const firmas: ArchivosEnviados['firmas'] = [];
    for (const firma of respuesta.firmas ?? []) {
      const documento = documentoDe(listo.envio.documentos, firma.comprobanteId);
      firmas.push({ firma, xmlArchivoId: await archivos.guardarXml(firma.comprobanteId, documento, firma.xmlFirmado) });
    }
    return { xmlArchivoId, firmas };
  }

  /** Relee el documento: si otro trabajo ya lo envió, no hace nada. */
  private async registrar(trabajo: TrabajoResumenFe, respuesta: RespuestaEnvioAsincrono, archivos: ArchivosEnviados): Promise<void> {
    const documento = await releerDocumento(this.dependencias, trabajo);
    if (documento?.datos.estado !== 'PENDIENTE') return;
    const solicitudes = await solicitudesDelDocumento(this.dependencias, trabajo);
    const versiones = versionesLeidas(documento, solicitudes);
    const ahora = this.dependencias.reloj.now();
    if (respuesta.resultado === 'TICKET' && respuesta.ticket) {
      documento.registrarEnvio(respuesta.ticket, archivos.xmlArchivoId, ahora);
      await this.anotarFirmas(archivos.firmas, ahora);
      for (const solicitud of solicitudes) solicitud.marcarEnviada();
    } else if (esRechazoDefinitivo(respuesta)) {
      documento.registrarRespuesta({ aceptado: false, codigo: respuesta.codigo, descripcion: respuesta.descripcion, cdrArchivoId: null }, ahora);
      await this.rechazarSolicitudes(solicitudes, documento, respuesta, ahora);
    } else {
      return;
    }
    await this.guardar(trabajo, documento, solicitudes, versiones);
  }

  private async anotarFirmas(firmas: ArchivosEnviados['firmas'], ahora: Date): Promise<void> {
    const { comprobantes } = this.dependencias;
    for (const { firma, xmlArchivoId } of firmas) {
      const comprobante = await comprobantes.porId(firma.comprobanteId);
      if (!comprobante || comprobante.datos.firmaResumen) continue;
      const versionLeida = comprobante.datos.version;
      comprobante.anotarFirmaResumen({ hash: firma.hash, xmlArchivoId }, ahora);
      await comprobantes.actualizarRespuesta(comprobante, versionLeida);
    }
  }

  private async rechazarSolicitudes(solicitudes: SolicitudBaja[], documento: EnvioAsincrono, respuesta: RespuestaEnvioAsincrono, ahora: Date): Promise<void> {
    for (const solicitud of solicitudes) {
      const comprobante = await this.dependencias.comprobantes.porId(solicitud.datos.comprobanteId);
      if (!comprobante) continue;
      solicitud.rechazar({ comprobante, identificador: documento.datos.identificador, codigo: respuesta.codigo, descripcion: respuesta.descripcion }, ahora);
    }
  }

  /** Los eventos en la misma transacción (outbox). */
  private async guardar(trabajo: TrabajoResumenFe, documento: EnvioAsincrono, solicitudes: SolicitudBaja[], versiones: VersionesLeidas): Promise<void> {
    await guardarDocumento(this.dependencias, trabajo, documento, solicitudes, versiones);
    for (const evento of [...documento.extraerEventos(), ...solicitudes.flatMap((solicitud) => solicitud.extraerEventos())]) await this.dependencias.publicador.publish(evento);
  }

  /** Un proveedor sin `sendSummary` no se reintenta: RECHAZADO. Lo demás se advierte y queda PENDIENTE. */
  private async registrarImpedido(trabajo: TrabajoResumenFe, impedido: EnvioImpedido): Promise<void> {
    const datos = { documento: impedido.documento.datos.identificador, proveedor: impedido.proveedor, motivo: impedido.motivo };
    this.dependencias.avisar(EVENTOS_LOG_ENVIO_ASINCRONO.impedido, datos);
    if (impedido.motivo !== MOTIVOS_NO_ENVIO.sinAdaptador) return;
    const sinServicio: RespuestaEnvioAsincrono = { resultado: 'NO_SOPORTADO', ticket: null, codigo: CODIGO_PROVEEDOR_SIN_ENVIO_ASINCRONO, descripcion: null };
    await this.dependencias.unidadDeTrabajo.run(() => this.registrar(trabajo, sinServicio, SIN_ARCHIVOS));
  }

  /** TR-RNF-026: sin credenciales ni datos del adquirente. */
  private informarResultado({ documento, envio }: EnvioListo, { resultado, codigo }: RespuestaEnvioAsincrono): void {
    this.dependencias.informar(EVENTOS_LOG_ENVIO_ASINCRONO.resultado, { documento: documento.datos.identificador, proveedor: envio.proveedor, resultado, codigo });
  }
}
