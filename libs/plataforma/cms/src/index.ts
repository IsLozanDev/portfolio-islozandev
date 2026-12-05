// TR-CMS (spec 83): sitio público por producto, dominios y marca.
export { VerificarDominiosPendientes, type ResultadoVerificacionDominios } from './application/verificar-dominios-pendientes.js';
export { crearVerificarDominiosPendientes, type OpcionesVerificacionDominios } from './infrastructure/crear-verificacion-dominios.js';
export { registrarEsquemasCms, ESQUEMAS_CMS } from './infrastructure/event-schemas.js';
export { ENTIDADES_CMS } from './infrastructure/typeorm/entidades.js';
