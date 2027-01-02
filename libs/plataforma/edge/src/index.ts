// TR-EDGE (spec 132): agentes locales de una sucursal, su enrolamiento y su canal con la nube.
export { EdgeModule, type EdgeOpciones } from './edge.module.js';
export { registrarEsquemasEdge, DECLARACIONES_EDGE } from './infrastructure/event-schemas.js';
export { ENTIDADES_EDGE } from './infrastructure/typeorm/entidades.js';
export { PERMISOS_EDGE } from './domain/permisos-edge.js';
export type { IntervalosCanal } from './interface/canal.gateway.js';
