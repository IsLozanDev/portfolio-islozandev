import type { ComunicacionBaja } from '../../domain/baja/comunicacion-baja.js';
import type { SolicitudBaja } from '../../domain/baja/solicitud-baja.js';
import type { EstadoEnvioAsincrono } from '../../domain/envio-asincrono.js';

/** fe.solicitud_baja y fe.comunicacion_baja sobre la transacción activa y el tenant del contexto (spec 55). */
export interface RepositorioBajas {
  /** La solicitud que no está RECHAZADA (ux_solicitud_baja_viva), si existe. */
  solicitudVivaDe(comprobanteId: string): Promise<SolicitudBaja | null>;
  /** La última solicitud del comprobante, viva o no, para el GET. */
  ultimaSolicitudDe(comprobanteId: string): Promise<SolicitudBaja | null>;
  solicitudesDelResumen(resumenId: string): Promise<SolicitudBaja[]>;
  solicitudDeComunicacion(comunicacionBajaId: string): Promise<SolicitudBaja | null>;
  /** BajaEnCursoError si otra transacción insertó la solicitud viva primero. */
  insertarSolicitud(solicitud: SolicitudBaja): Promise<void>;
  actualizarSolicitud(solicitud: SolicitudBaja, versionEsperada: number): Promise<void>;
  /** Bajo el bloqueo del emisor (RepositorioResumenes.bloquearEmisor). */
  siguienteCorrelativo(emisorId: string, fechaGeneracion: string): Promise<number>;
  insertarComunicacion(comunicacion: ComunicacionBaja): Promise<void>;
  comunicacionPorId(comunicacionBajaId: string): Promise<ComunicacionBaja | null>;
  idsComunicacionesEnEstado(emisorId: string, estado: EstadoEnvioAsincrono): Promise<string[]>;
  actualizarComunicacion(comunicacion: ComunicacionBaja, versionEsperada: number): Promise<void>;
}
