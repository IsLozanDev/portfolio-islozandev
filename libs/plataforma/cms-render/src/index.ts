export {
  esTipoEstatico,
  TIPOS_ESTATICOS,
  type AccionBloque,
  type BloquePagina,
  type ContenidoGaleria,
  type ContenidoHero,
  type ContenidoLlamadaAccion,
  type ContenidoMapa,
  type ContenidoServicios,
  type ContenidoTestimonios,
  type ContenidoTexto,
  type ImagenBloque,
  type ImagenesPagina,
  type ImagenGaleria,
  type ServicioBloque,
  type TestimonioBloque,
  type TipoEstatico,
} from './lib/models/bloque';
export { MARCA_RENDER_POR_DEFECTO, type MarcaRender } from './lib/models/marca-sitio';
export {
  CONTRASTE_MINIMO_AA,
  contraste,
  contrasteInsuficiente,
  esColorValido,
  FONDO_SITIO,
  textoLegibleSobre,
} from './lib/utils/contraste';
export { variablesMarca, type VariablesMarca } from './lib/utils/variables-marca';
export { convertirMarkdown, esEnlacePermitido } from './lib/utils/markdown';
export { MarkdownPipe } from './lib/pipes/markdown.pipe';
export { PaginaComponent } from './lib/components/pagina/pagina.component';
