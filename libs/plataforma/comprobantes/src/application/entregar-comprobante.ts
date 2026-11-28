import type { AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { Clock, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import {
  CODIGO_CPE_EMITIDO,
  PersonaSinCorreoError,
  type AdjuntoNotificacion,
  type Destinatario,
  type EstadoMensaje,
  type NotificacionPort,
  type NotificacionRegistrada,
} from '@vitrina/plataforma/notificaciones';
import type { Comprobante } from '../domain/comprobante/comprobante.js';
import type { EstadoComprobante } from '../domain/comprobante/tipo-comprobante.js';
import { claveDeEntrega, claveDeReenvio } from '../domain/entrega/clave-entrega.js';
import type { Entrega, OrigenEntrega } from '../domain/entrega/entrega.js';
import { nombreAdjunto } from '../domain/entrega/nombre-adjunto.js';
import { variablesEntrega } from '../domain/entrega/variables-entrega.js';
import { ComprobanteNoEncontradoError, ComprobanteNoEntregableError, EntregaSinDestinatarioError } from '../domain/errores.js';
import type { EmpresaEmisoraPort } from './ports/empresa-emisora.port.js';
import type { RepositorioComprobantes } from './ports/repositorio-comprobantes.js';
import type { RepositorioEntregas } from './ports/repositorio-entregas.js';
import type { ObtenerRepresentacion } from './representacion/obtener-representacion.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export interface DependenciasEntregaComprobante {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  comprobantes: Pick<RepositorioComprobantes, 'porId'>;
  empresas: Pick<EmpresaEmisoraPort, 'obtener'>;
  representacion: Pick<ObtenerRepresentacion, 'asegurarArchivo'>;
  notificaciones: Pick<NotificacionPort, 'enviar'>;
  entregas: RepositorioEntregas;
  /** Solo la usa el reenvío manual. */
  auditoria: Pick<AuditoriaPort, 'registrar'>;
  informar: Registrar;
  avisar: Registrar;
}

/** Lo que el consumidor de `cpe.aceptado` toma del evento entregado. */
export interface EventoAceptado {
  eventId: string;
  comprobanteId: string;
}

export interface SolicitudReenvio {
  /** Si viene, se manda a este correo y el comprobante no cambia (TR-RN-022). */
  correo?: string;
  /** El encabezado `Idempotency-Key` (uuid). */
  claveIdempotencia: string;
}

export interface EntregaRegistrada {
  entregaId: string;
  mensajeId: string;
  /** El estado del mensaje en NOT: ENCOLADO, DESCARTADO, etc. */
  estado: EstadoMensaje;
}

export const ENTIDAD_COMPROBANTE_ENTREGADO = 'comprobante_fe';
export const ACCION_ENTREGAR_COMPROBANTE = 'fe.comprobante.entregar';
export const EVENTO_ENTREGA_REGISTRADA = 'fe.entrega.registrada';
export const EVENTO_SIN_DESTINATARIO = 'fe.entrega.sin_destinatario';
export const EVENTO_SIN_XML = 'fe.entrega.sin_xml';
const ESTADOS_ENTREGABLES: readonly EstadoComprobante[] = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'];
const FORMATO_ADJUNTO = 'A4';
const MIME_PDF = 'application/pdf';
const MIME_XML = 'application/xml';
const FINALIDAD_COMPROBANTE = 'TRANSACCIONAL';

/** El comprobante aceptado con lo que el correo necesita del emisor. */
interface Entregable {
  comprobante: Comprobante;
  ruc: string;
  razonSocial: string;
}

interface Envio {
  entregable: Entregable;
  destinatario: Destinatario;
  origen: OrigenEntrega;
  claveIdempotencia: string;
  solicitadoPor: string | null;
}

/**
 * TR-RF-062, parte de correo: el comprobante aceptado al adquirente por TR-NOT, con la plantilla CPE_EMITIDO, finalidad
 * TRANSACCIONAL (respeta las bajas del canal, TR-RN-025) y el PDF A4 y el XML firmado adjuntos. El PDF se asegura antes
 * de la transacción que registra el mensaje y la entrega. Los logs llevan ids, serie-número y el hash del destino;
 * nunca el correo ni el nombre del adquirente (TR-RNF-026).
 */
export class EntregarComprobante {
  constructor(private readonly dependencias: DependenciasEntregaComprobante) {}

  /** Consumidor de `cpe.aceptado`: un comprobante no aceptado o sin destinatario termina sin error. */
  async automatica(evento: EventoAceptado): Promise<void> {
    const entregable = await this.leerEntregable(evento.comprobanteId);
    if (!esEntregable(entregable.comprobante)) return;
    const destinatario = destinatarioDelComprobante(entregable.comprobante);
    if (!destinatario) return this.registrarSinDestinatario(entregable.comprobante, 'AUTOMATICA');
    try {
      await this.enviar({ entregable, destinatario, origen: 'AUTOMATICA', claveIdempotencia: claveDeEntrega(evento.eventId), solicitadoPor: null });
    } catch (error) {
      if (!(error instanceof PersonaSinCorreoError)) throw error;
      this.registrarSinDestinatario(entregable.comprobante, 'AUTOMATICA');
    }
  }

  /** `POST /v1/fe/comprobantes/{id}/entrega`. ComprobanteNoEntregableError (409) o EntregaSinDestinatarioError (422). */
  async manual(comprobanteId: string, solicitud: SolicitudReenvio): Promise<EntregaRegistrada> {
    const entregable = await this.leerEntregable(comprobanteId);
    const { comprobante } = entregable;
    if (!esEntregable(comprobante)) throw new ComprobanteNoEntregableError(comprobante.datos.estado);
    const destinatario = solicitud.correo ? { correo: solicitud.correo } : destinatarioDelComprobante(comprobante);
    if (!destinatario) throw new EntregaSinDestinatarioError();
    const claveIdempotencia = claveDeReenvio(comprobante.id, solicitud.claveIdempotencia);
    const solicitadoPor = this.dependencias.contexto.current().actorId ?? null;
    try {
      return await this.enviar({ entregable, destinatario, origen: 'MANUAL', claveIdempotencia, solicitadoPor });
    } catch (error) {
      if (error instanceof PersonaSinCorreoError) throw new EntregaSinDestinatarioError();
      throw error;
    }
  }

  /** ComprobanteNoEncontradoError también si es de otro tenant (RLS). */
  private leerEntregable(comprobanteId: string): Promise<Entregable> {
    const { unidadDeTrabajo, comprobantes, empresas } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const comprobante = await comprobantes.porId(comprobanteId);
      if (!comprobante) throw new ComprobanteNoEncontradoError();
      const empresa = await empresas.obtener(comprobante.datos.empresaId);
      return { comprobante, ruc: empresa.ruc, razonSocial: empresa.razonSocial };
    });
  }

  private async enviar(envio: Envio): Promise<EntregaRegistrada> {
    const adjuntos = await this.adjuntosDe(envio.entregable);
    const { entrega, registrada, nueva } = await this.dependencias.unidadDeTrabajo.run(() => this.registrarEnTransaccion(envio, adjuntos));
    this.dependencias.informar(EVENTO_ENTREGA_REGISTRADA, {
      comprobante_id: entrega.comprobanteId,
      comprobante: envio.entregable.comprobante.numeroFormateado,
      origen: entrega.origen,
      estado: registrada.estado,
      destino_hash: entrega.destinoHash,
      con_xml: entrega.conXml,
      repetida: !nueva,
    });
    return { entregaId: entrega.id, mensajeId: entrega.mensajeId, estado: registrada.estado };
  }

  /** El PDF A4 se asegura fuera de la transacción: si después falla, el guardado se reutiliza por su huella. */
  private async adjuntosDe({ comprobante, ruc }: Entregable): Promise<AdjuntoNotificacion[]> {
    const pdfArchivoId = await this.dependencias.representacion.asegurarArchivo(comprobante.id, FORMATO_ADJUNTO);
    const pdf = { archivoId: pdfArchivoId, nombre: nombreAdjunto(ruc, comprobante, 'pdf'), mime: MIME_PDF };
    const xmlArchivoId = comprobante.datos.respuesta?.xmlArchivoId ?? null;
    if (xmlArchivoId === null) {
      this.dependencias.avisar(EVENTO_SIN_XML, { comprobante_id: comprobante.id, comprobante: comprobante.numeroFormateado });
      return [pdf];
    }
    return [pdf, { archivoId: xmlArchivoId, nombre: nombreAdjunto(ruc, comprobante, 'xml'), mime: MIME_XML }];
  }

  /** Mensaje de NOT y fila de fe.entrega en la misma transacción; el reenvío nuevo queda auditado en ella. */
  private async registrarEnTransaccion(envio: Envio, adjuntos: AdjuntoNotificacion[]): Promise<{ entrega: Entrega; registrada: NotificacionRegistrada; nueva: boolean }> {
    const { notificaciones, entregas, ids, reloj } = this.dependencias;
    const { entregable, destinatario, origen, claveIdempotencia, solicitadoPor } = envio;
    const registrada = await notificaciones.enviar({
      plantilla: CODIGO_CPE_EMITIDO,
      destinatario,
      variables: variablesEntrega(entregable.comprobante, entregable.razonSocial),
      finalidad: FINALIDAD_COMPROBANTE,
      claveIdempotencia,
      adjuntos,
    });
    const propuesta: Entrega = {
      id: ids.next(),
      comprobanteId: entregable.comprobante.id,
      mensajeId: registrada.mensajeId,
      origen,
      destinoHash: registrada.destinoHash,
      conXml: adjuntos.length > 1,
      solicitadoPor,
      creadoEn: reloj.now(),
    };
    const entrega = await entregas.registrar(propuesta);
    const nueva = entrega.id === propuesta.id;
    if (nueva && origen === 'MANUAL') await this.auditar(entrega, registrada.estado);
    return { entrega, registrada, nueva };
  }

  /** Sin el correo (TR-RNF-026): el destino queda por su hash. */
  private auditar(entrega: Entrega, estado: EstadoMensaje): Promise<void> {
    return this.dependencias.auditoria.registrar({
      accion: ACCION_ENTREGAR_COMPROBANTE,
      entidadTipo: ENTIDAD_COMPROBANTE_ENTREGADO,
      entidadId: entrega.comprobanteId,
      despues: { entrega_id: entrega.id, mensaje_id: entrega.mensajeId, estado, con_xml: entrega.conXml, destino_hash: entrega.destinoHash },
    });
  }

  private registrarSinDestinatario(comprobante: Comprobante, origen: OrigenEntrega): void {
    this.dependencias.avisar(EVENTO_SIN_DESTINATARIO, { comprobante_id: comprobante.id, comprobante: comprobante.numeroFormateado, origen });
  }
}

function esEntregable(comprobante: Comprobante): boolean {
  return ESTADOS_ENTREGABLES.includes(comprobante.datos.estado);
}

/** `adquirente.correo` primero; si no, la persona de TR-PER (NOT resuelve su correo principal). */
function destinatarioDelComprobante(comprobante: Comprobante): Destinatario | null {
  const { correo, personaId } = comprobante.datos.adquirente;
  if (correo) return { correo };
  if (personaId) return { personaId };
  return null;
}
