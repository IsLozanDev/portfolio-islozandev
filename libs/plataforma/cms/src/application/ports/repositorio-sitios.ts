import type { Sitio } from '../../domain/sitio.js';

/** `cms.sitio` del tenant del contexto, en la transacción activa. */
export interface RepositorioSitios {
  porId(sitioId: string): Promise<Sitio | null>;
  porProducto(productoCodigo: string): Promise<Sitio | null>;
  listar(): Promise<Sitio[]>;
  /** Subdominio de otro sitio → `SubdominioNoDisponibleError`; segundo sitio del producto → `SitioYaExisteError`. */
  insertar(sitio: Sitio): Promise<void>;
  /** `ConflictoVersionError` si la fila ya no está en `versionEsperada`. */
  actualizar(sitio: Sitio, versionEsperada: number): Promise<void>;
}
