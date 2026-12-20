/** Permisos del CMS declarados en el manifiesto PLAT (specs 83 y 84), para `@Permiso`. Editar páginas incluye publicar. */
export const PERMISOS_CMS = {
  consultar: 'plat.sitio.consultar',
  configurar: 'plat.sitio.configurar',
  consultarPaginas: 'plat.pagina.consultar',
  editarPaginas: 'plat.pagina.editar',
} as const;
