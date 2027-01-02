import type { CodigoActivacion } from '../../domain/codigo-activacion.js';

/** Otra petición abrió un código de la misma sucursal a la vez: hay que repetir la transacción. */
export class CodigoAbiertoALaVezError extends Error {}

/** Dentro de UnitOfWork.run; solo ve el tenant del contexto. */
export interface RepositorioCodigos {
  anularAbiertos(sucursalId: string, ahora: Date): Promise<void>;
  /** CodigoAbiertoALaVezError si otra transacción abrió uno después de `anularAbiertos`. */
  insertar(codigo: CodigoActivacion): Promise<void>;
  /** Con la fila bloqueada: dos canjes del mismo código van uno después del otro. */
  porIdParaCanjear(codigoId: string): Promise<CodigoActivacion | null>;
  /** Solo si sigue sin usar, sin anular y sin vencer. Devuelve si cambió. */
  marcarUsado(codigoId: string, agenteId: string, ahora: Date): Promise<boolean>;
}
