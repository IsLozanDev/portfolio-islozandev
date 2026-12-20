// TR-CMS (specs 83 y 84): sitio público por producto, dominios, marca, páginas y bloques.
export { CmsModule, type CmsOpciones, type OpcionesGeocodificacion } from './cms.module.js';
export { VerificarDominiosPendientes, type ResultadoVerificacionDominios } from './application/verificar-dominios-pendientes.js';
export { crearAutorizadorPagina } from './infrastructure/arc/crear-autorizador-pagina.js';
export { crearAutorizadorSitio } from './infrastructure/arc/crear-autorizador-sitio.js';
export { crearVerificarDominiosPendientes, type OpcionesVerificacionDominios } from './infrastructure/crear-verificacion-dominios.js';
export { registrarEsquemasCms, DECLARACIONES_CMS } from './infrastructure/event-schemas.js';
export { ENTIDADES_CMS } from './infrastructure/typeorm/entidades.js';
export { PERMISOS_CMS } from './domain/permisos-cms.js';
export { TIPOS_BLOQUE } from './application/ports/tipos-bloque.js';
export type { EsquemaBloque, TipoBloque } from './domain/bloques/tipo-bloque.js';
