// TR-EVT: relay del outbox, suscriptores y reproceso (spec 11); registro de esquemas y catálogo (spec 72). Solo este archivo es público.
export { ConsultarCatalogoEventos, type TipoDeEventoCatalogado, type VersionDeEvento } from './application/consultar-catalogo-eventos.js';
export { MODO_ARRANQUE_POR_DEFECTO, MODOS_ARRANQUE_ESQUEMAS, type ModoArranqueEsquemas } from './application/modo-arranque.js';
export type { CatalogoEventos, EsquemaRegistrado, FiltroEsquemas, RegistroEsquemas, SesionRegistroEsquemas } from './application/ports/catalogo.js';
export { RegistrarEsquemas, type RegistrarEsquemasComando, type ResultadoRegistroEsquemas } from './application/registrar-esquemas.js';
export { LIMITE_FALLIDOS_POR_DEFECTO, LIMITE_MAXIMO_FALLIDOS, ListarFallidos, type ConsultaFallidos } from './application/listar-fallidos.js';
export {
  ReprocesarFallidos,
  type MotivoOmision,
  type ReprocesarFallidosComando,
  type ResultadoReproceso,
} from './application/reprocesar-fallidos.js';
export { PROBLEMAS_CONTRATO, verificarContrato } from './domain/contrato-esquemas.js';
export {
  REGLAS_COMPATIBILIDAD,
  VERSIONES_ANTERIORES_COMPARADAS,
  verificarCompatibilidad,
  type ReglaCompatibilidad,
  type RupturaCompatibilidad,
} from './domain/compatibilidad-esquemas.js';
export {
  EsquemasRechazadosError,
  EsquemasSinRegistrarError,
  EventoNoFallidoError,
  IntentosInvalidosError,
  NombreConsumidorInvalidoError,
  SuscripcionDuplicadaError,
  SuscripcionSinDeclararError,
  TipoDeEventoNoEncontradoError,
} from './domain/errores.js';
export type { EventoEntregado, OrigenEvento } from './domain/evento-entregado.js';
export { ESTADOS_FALLIDO, type EstadoFallido, type EventoFallido } from './domain/evento-fallido.js';
export { PERMISOS_EVT } from './domain/permisos-evt.js';
export {
  DECISIONES_REGISTRO,
  describirRechazo,
  esRechazo,
  ordenarDeclaraciones,
  planificarRegistro,
  type DecisionRegistro,
  type ResultadoDeclaracion,
} from './domain/registro-esquemas.js';
export { EventosModule, type EventosApiOpciones, type EventosWorkerOpciones, type OpcionesEsquemas, type OpcionesRelay } from './eventos.module.js';
export type { PoliticaReintentos } from './infrastructure/bullmq/politica-reintentos.js';
export type { EstadoOutbox, LectorEstadoOutbox } from './application/ports/estado-outbox.js';
export { CatalogoEventosTypeOrm } from './infrastructure/typeorm/catalogo-eventos.typeorm.js';
export { ENTIDADES_EVT } from './infrastructure/typeorm/entidades.js';
export { LectorEstadoOutboxTypeOrm } from './infrastructure/typeorm/lector-estado-outbox.typeorm.js';
export { camposEntornoEventos } from './interface/entorno-eventos.js';
export { SuscribirEvento } from './interface/suscribir-evento.decorator.js';
