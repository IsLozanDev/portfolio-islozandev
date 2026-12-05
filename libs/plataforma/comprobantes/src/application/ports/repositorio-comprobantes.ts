import type { Comprobante } from '../../domain/comprobante/comprobante.js';
import type { NotaDelOrigen } from '../../domain/nota/saldo.js';

/** Sobre la transacción activa y el tenant del contexto (regla 3). */
export interface RepositorioComprobantes {
  porClave(claveIdempotencia: string): Promise<Comprobante | null>;
  porId(comprobanteId: string): Promise<Comprobante | null>;
  /** Como porId, con la fila bloqueada hasta el commit (FOR UPDATE): las notas de un mismo origen se emiten de a una. */
  porIdParaNota(comprobanteId: string): Promise<Comprobante | null>;
  /** Tipo, total y estado de las notas emitidas sobre el comprobante, para su saldo (spec 54). */
  notasDe(comprobanteOrigenId: string): Promise<NotaDelOrigen[]>;
  /** Cabecera, líneas y cuotas. EmisionConcurrenteError si otra emisión con la misma clave confirmó primero. */
  guardar(comprobante: Comprobante): Promise<void>;
  /** La respuesta de SUNAT (spec 52), solo si la fila sigue en `versionEsperada`; si no, ConflictError. */
  actualizarRespuesta(comprobante: Comprobante, versionEsperada: number): Promise<void>;
  /** El CDR recuperado (spec 56b): solo `cdr_archivo_id`, la versión y la modificación. ConflictError como arriba. */
  actualizarCdr(comprobante: Comprobante, versionEsperada: number): Promise<void>;
  /** Spec 55: la baja aceptada; solo estado, versión y modificación (el trigger de 02j no deja más). ConflictError como arriba. */
  actualizarAnulacion(comprobante: Comprobante, versionEsperada: number): Promise<void>;
}
