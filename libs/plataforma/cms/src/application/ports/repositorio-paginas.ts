import type { Pagina } from '../../domain/pagina.js';

/** `cms.pagina` y `cms.version_pagina` del tenant del contexto, en la transacción activa. */
export interface RepositorioPaginas {
  /** Con su borrador y su versión publicada; las archivadas no se cargan. */
  porId(paginaId: string): Promise<Pagina | null>;
  /** Ordenadas con la portada primero y después por slug. */
  listarDelSitio(sitioId: string): Promise<Pagina[]>;
  contarDelSitio(sitioId: string): Promise<number>;
  portadaDelSitio(sitioId: string): Promise<Pagina | null>;
  /** Slug repetido en el sitio → `SlugEnUsoError`. */
  insertar(pagina: Pagina): Promise<void>;
  /**
   * Guarda la página y sus versiones: archiva la que dejó de estar publicada y borra el borrador descartado.
   * `ConflictoVersionPaginaError` si la fila ya no está en `versionEsperada`; slug repetido → `SlugEnUsoError`.
   */
  actualizar(pagina: Pagina, versionEsperada: number): Promise<void>;
  /** Borra la página y sus versiones. Solo una nunca publicada: la RLS no deja borrar otra. */
  eliminar(pagina: Pagina): Promise<void>;
  /** Borra las archivadas más antiguas y deja `conservar`. Devuelve cuántas borró. */
  podarArchivadas(paginaId: string, conservar: number): Promise<number>;
}
