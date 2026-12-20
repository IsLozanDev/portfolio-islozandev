import type { EstadoPagina } from '../models/estado-pagina';
import type { PaginaResumen } from '../models/pagina';

export interface FiltroPaginas {
  texto: string;
  estado: EstadoPagina | null;
}

export const FILTRO_PAGINAS_VACIO: FiltroPaginas = { texto: '', estado: null };

/** En el navegador: la lista llega completa (máximo 200). El texto busca en título y slug, sin distinguir mayúsculas. */
export function filtrarPaginas(paginas: readonly PaginaResumen[], filtro: FiltroPaginas): PaginaResumen[] {
  const buscado = filtro.texto.trim().toLocaleLowerCase();
  return paginas.filter(
    (pagina) =>
      (filtro.estado === null || pagina.estado === filtro.estado) &&
      (buscado === '' || pagina.titulo.toLocaleLowerCase().includes(buscado) || pagina.slug.includes(buscado)),
  );
}
