import type { PaginaResumen } from '../models/pagina';

/** Lo que el back admite sobre una página según su estado (reglas de `Pagina` del spec 84). */
export interface AccionesPagina {
  publicar: boolean;
  despublicar: boolean;
  marcarPortada: boolean;
  eliminar: boolean;
  descartarBorrador: boolean;
}

/** El slug y la eliminación dependen de si se publicó alguna vez, aunque hoy esté despublicada. */
export function seHaPublicado(pagina: PaginaResumen): boolean {
  return pagina.versionPublicada !== null;
}

export function slugEditable(pagina: PaginaResumen): boolean {
  return !seHaPublicado(pagina);
}

export function accionesDe(pagina: PaginaResumen): AccionesPagina {
  const publicada = pagina.estado === 'PUBLICADA';
  return {
    publicar: pagina.tieneBorrador || pagina.estado === 'DESPUBLICADA',
    despublicar: publicada && !pagina.esPortada,
    marcarPortada: publicada && !pagina.esPortada,
    eliminar: !pagina.esPortada && !seHaPublicado(pagina),
    descartarBorrador: pagina.tieneBorrador && seHaPublicado(pagina),
  };
}

/** Una página publicada con borrador muestra el chip «Cambios sin publicar». */
export function tieneCambiosSinPublicar(pagina: PaginaResumen): boolean {
  return pagina.estado === 'PUBLICADA' && pagina.tieneBorrador;
}
