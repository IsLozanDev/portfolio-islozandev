// TR-CMS (spec 83): sitio público por producto, dominios y marca.
export { CmsModule, type CmsOpciones } from './cms.module.js';
export { VerificarDominiosPendientes, type ResultadoVerificacionDominios } from './application/verificar-dominios-pendientes.js';
export { crearAutorizadorSitio } from './infrastructure/arc/crear-autorizador-sitio.js';
export { crearVerificarDominiosPendientes, type OpcionesVerificacionDominios } from './infrastructure/crear-verificacion-dominios.js';
export { registrarEsquemasCms, DECLARACIONES_CMS } from './infrastructure/event-schemas.js';
export { ENTIDADES_CMS } from './infrastructure/typeorm/entidades.js';
export { PERMISOS_CMS } from './domain/permisos-cms.js';
