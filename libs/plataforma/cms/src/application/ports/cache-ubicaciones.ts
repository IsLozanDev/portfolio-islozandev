import type { LugarEncontrado } from './geocodificador.js';

/** Caché común a todos los tenants y tope de pedidos al proveedor (84h). Las claves no llevan la dirección, el tenant ni el usuario en claro. */
export interface CacheUbicaciones {
  leer(clave: string): Promise<LugarEncontrado[] | null>;
  guardar(clave: string, lugares: LugarEncontrado[], vigenciaSegundos: number): Promise<void>;
  /** Turno de toda la plataforma para un pedido al proveedor; `false` si otro lo tomó en el último segundo. */
  tomarTurno(): Promise<boolean>;
  /** Suma una búsqueda del usuario en la ventana de un minuto y devuelve cuántas lleva. */
  contarBusqueda(usuarioId: string): Promise<number>;
}
