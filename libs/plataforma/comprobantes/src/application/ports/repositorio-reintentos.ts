import type { ReintentoEnvio } from '../../domain/reintento/reintento-envio.js';

/** Lo que devuelven las funciones entre tenants: solo ids; el worker relee la fila con el contexto del tenant. */
export interface ReintentoDebido {
  comprobanteId: string;
  tenantId: string;
  intentos: number;
}

/** fe.reintento_envio. `porComprobante` y `guardar` van en la transacción y el tenant del contexto. */
export interface RepositorioReintentos {
  porComprobante(comprobanteId: string): Promise<ReintentoEnvio | null>;
  /**
   * Inserta si `versionLeida` es null; si no, actualiza solo si la fila sigue en esa versión. Lanza ConflictError si
   * otra operación la cambió o la insertó antes.
   */
  guardar(reintento: ReintentoEnvio, versionLeida: number | null): Promise<void>;
  /** PENDIENTE con el próximo intento vencido, de todos los tenants. Fuera de toda transacción. */
  debidos(ahora: Date, limite: number): Promise<ReintentoDebido[]>;
  /** PENDIENTE sin alerta a 24 h o menos del plazo, de todos los tenants. Fuera de toda transacción. */
  porAlertar(ahora: Date, limite: number): Promise<ReintentoDebido[]>;
}
