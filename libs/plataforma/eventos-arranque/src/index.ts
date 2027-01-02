// Registro único de los esquemas de evento de la plataforma (spec 72). Importa las trece libs con eventos, así que
// solo lo usan las apps y sus CLI: `eventos` no puede hacerlo porque ellas lo importan por `@SuscribirEvento`.
// Solo este archivo es público.
export { DECLARACIONES_PLATAFORMA, registrarEsquemasPlataforma } from './infrastructure/declaraciones-plataforma.js';
export { InstantaneaEsquemasArchivo, leerInstantanea, RUTA_INSTANTANEA_ESQUEMAS } from './infrastructure/instantanea-esquemas.archivo.js';
