export {
  esTipoEstatico,
  TIPOS_ESTATICOS,
  DISPOSICION_LATERAL,
  type AccionBloque,
  type BloquePagina,
  type CapaSecuencia,
  type ContenidoCinta,
  type ContenidoGaleria,
  type ContenidoHero,
  type ContenidoLlamadaAccion,
  type ContenidoMapa,
  type ContenidoSecuencia,
  type ContenidoServicios,
  type ContenidoTestimonios,
  type ContenidoTexto,
  type DisposicionGaleria,
  type ImagenBloque,
  type ImagenesPagina,
  type ImagenGaleria,
  type ServicioBloque,
  type TestimonioBloque,
  type TipoEstatico,
} from './lib/models/bloque';
export { ANIMACIONES_POR_TIPO, type Animacion } from './lib/models/animacion';
export {
  esFondoPropio,
  FONDO_POR_TIPO,
  fondoDeBloque,
  fondoDelTipo,
  FONDOS_MARCA,
  type FondoBloque,
  type FondoMarca,
} from './lib/models/fondo';
export { MARCA_RENDER_POR_DEFECTO, type MarcaRender } from './lib/models/marca-sitio';
export {
  ENLACES_LEGALES,
  MARCO_RENDER_VACIO,
  REDES_SITIO,
  type ContactoSitio,
  type EnlaceLegal,
  type EnlaceLegalSitio,
  type EnlaceSitio,
  type FilaHorario,
  type MarcoResuelto,
  type RedSitio,
} from './lib/models/marco';
export { enlacesPublicados, esEnlaceExterno, hrefDeEnlace } from './lib/utils/enlaces-navegacion';
export { enlaceCorreo, enlaceTelefono, enlaceWhatsapp } from './lib/utils/enlaces-contacto';
export {
  CONTRASTE_MINIMO_AA,
  contraste,
  contrasteInsuficiente,
  esColorValido,
  FONDO_SITIO,
  textoLegibleSobre,
} from './lib/utils/contraste';
export { variablesFondo, type VariablesFondo } from './lib/utils/variables-fondo';
export { variablesMarca, type VariablesMarca } from './lib/utils/variables-marca';
export { convertirMarkdown, esEnlacePermitido } from './lib/utils/markdown';
export { MarkdownPipe } from './lib/pipes/markdown.pipe';
export { PaginaComponent } from './lib/components/pagina/pagina.component';
export { CmsMapaComponent } from './lib/components/mapa/mapa.component';
export { CONFIG_MAPA, type ConfigMapa } from './lib/config/mapa.config';
export type { CoordenadasMapa } from './lib/models/mapa';
export { PieSitioComponent } from './lib/components/pie-sitio/pie-sitio.component';
