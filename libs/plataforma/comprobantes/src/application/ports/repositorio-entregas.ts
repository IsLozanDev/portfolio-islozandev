import type { Entrega } from '../../domain/entrega/entrega.js';

/** fe.entrega, sobre la transacción activa y el tenant del contexto (regla 3). Solo inserción. */
export interface RepositorioEntregas {
  /** Si el mensaje ya tiene su entrega (el mismo envío repetido), devuelve la existente en vez de insertar otra. */
  registrar(entrega: Entrega): Promise<Entrega>;
}
