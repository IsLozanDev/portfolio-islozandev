import type { Dominio } from '../../domain/dominio.js';

/** `cms.dominio` del tenant del contexto, en la transacción activa. */
export interface RepositorioDominios {
  porId(dominioId: string): Promise<Dominio | null>;
  /** Los no retirados del sitio, primero el subdominio. */
  vigentesDelSitio(sitioId: string): Promise<Dominio[]>;
  /** Host vigente en otro sitio → `DominioEnUsoError`; segundo propio vigente → `DominioPropioExistenteError`. */
  insertar(dominio: Dominio): Promise<void>;
  /** `ConflictoVersionError` si la fila ya no está en `versionEsperada`. */
  actualizar(dominio: Dominio, versionEsperada: number): Promise<void>;
}
