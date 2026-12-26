export { AUDITORIA, type AuditoriaPort } from './application/ports/auditoria.port.js';
export { AuditoriaModule } from './auditoria.module.js';
export { ENTIDADES_AUDITORIA } from './infrastructure/typeorm/entidades.js';
export { ENTIDADES_INCIDENTES } from './infrastructure/typeorm/entidades-incidente.js';
export { ENTIDADES_ARCO } from './infrastructure/typeorm/entidades-arco.js';
export { Auditable, AuditableInterceptor, type OpcionesAuditable } from './interface/auditable.interceptor.js';
export { EVENTOS_AUDITADOS } from './interface/auditoria.consumidor.js';
export {
  ACCION_ACCESO_SENSIBLE,
  FINALIDADES,
  TIPOS_RECURSO_SENSIBLE,
  type EntradaAccesoSensible,
  type EntradaAuditoria,
  type Finalidad,
  type TipoRecursoSensible,
} from './domain/entradas.js';
export { CAMPOS_ENMASCARADOS } from './domain/enmascarado.js';
export {
  AccionInvalidaError,
  ActorRequeridoError,
  AuditoriaNoDisponibleError,
  EventoAuditoriaNoEncontradoError,
  ExportacionDemasiadoGrandeError,
  FiltroAuditoriaInvalidoError,
  LongitudExcedidaError,
  RangoInvalidoError,
  SinVerificacionesError,
  SucursalFueraDeAlcanceError,
  TicketRequeridoError,
} from './domain/errores.js';

// Consulta e integridad (spec 20b).
export { PERMISOS_AUD } from './domain/permisos-aud.js';
export { calcularCambios, type Cambio } from './domain/cambios.js';
export type { FiltroAuditoria, Paginacion, TipoEventoAuditoria } from './domain/filtro-auditoria.js';
export type { ModoVerificacion, MotivoRotura, Verificacion } from './domain/verificacion.js';
export {
  EVENTOS_AUD,
  type ArcoEjecucionAprobada,
  type ArcoPorVencer,
  type ArcoRespondida,
  type ArcoSolicitado,
  type IncidentePorVencer,
  type IncidenteRegistrado,
  type IntegridadRota,
} from './domain/eventos.js';
export { DECLARACIONES_AUD, registrarEsquemasAud } from './infrastructure/event-schemas.js';
export { VerificarIntegridad } from './application/verificar-integridad.js';
export { VerificarTodosLosTenants, type ResultadoVerificacionDiaria } from './application/verificar-todos-los-tenants.js';

// Incidentes de seguridad de datos (spec 63).
export type { FabricaDe, IncidentesApiOpciones, IncidentesWorkerOpciones } from './incidentes.proveedores.js';
export type { VerificadorOperador } from './application/ports/verificador-operador.port.js';
export type { DatosTenantsAfectados, TenantAfectado } from './application/ports/datos-tenants-afectados.port.js';
export type { EjecutarEnTenant, TenantOperador } from './application/ports/tenant-operador.port.js';
export { AlertarPlazosIncidentes, EVENTOS_LOG_PLAZOS } from './application/incidentes/alertar-plazos-incidentes.js';
export { CONSUMIDOR_INCIDENTES } from './interface/integridad-rota.consumidor.js';
export { PLAZO_NOTIFICACION_HORAS, UMBRALES_ALERTA_HORAS, type UmbralAlerta } from './domain/incidente/estados-incidente.js';

// Solicitudes ARCO (spec 64).
export type { ArcoApiOpciones, ArcoWorkerOpciones } from './arco.proveedores.js';
export type { CalendarioArco, DocumentoIdentidadArco, PlazosArco, TitularPersona } from './application/ports/dependencias-externas-arco.port.js';
export type { CorreoTitularArco, CorreoTitularComando } from './application/ports/correo-titular-arco.port.js';
export type { DocumentoArco } from './domain/arco/documento-identidad.js';
export type { ParametroPlazoArco } from './domain/arco/plazo-arco.js';
export { AlertarPlazosArco, EVENTOS_LOG_PLAZOS_ARCO } from './application/arco/alertar-plazos-arco.js';
export { crearAutorizadorSolicitudArco } from './infrastructure/arc/autorizador-solicitud-arco.js';
export { CONSUMIDOR_CONSTANCIA_ARCO } from './interface/arco-solicitado.consumidor.js';
export { CATEGORIA_DOCUMENTO_IDENTIDAD, ENTIDAD_SOLICITUD_ARCO } from './domain/arco/documento-identidad.js';
export { PLANTILLA_CONSTANCIA_ARCO } from './domain/arco/constancia-arco.js';

// Atención de solicitudes ARCO (spec 65).
export type { AportanteArco, TitularAporte } from './application/ports/aportes-arco.port.js';
export type { AlmacenCompiladoArco, CompiladoPorGuardar } from './application/ports/almacen-compilado-arco.port.js';
export type { AdjuntoCorreoTitular } from './application/ports/correo-titular-arco.port.js';
export { APORTE_SIN_DATOS, type DatosAporte, type ResultadoAporte } from './domain/arco/aporte-arco.js';
export { CATEGORIA_COMPILADO_ARCO, MIME_COMPILADO_ARCO } from './domain/arco/compilado-arco.js';

// Cancelación ARCO (spec 68).
export type { EjecutorCancelacion, TitularCancelacion } from './application/ports/cancelacion-arco.port.js';
export {
  CANCELACION_CON_ERROR,
  CANCELACION_SIN_DATOS,
  type DetalleCancelacion,
  type RespuestaEjecutor,
  type ResultadoIntentoCancelacion,
} from './domain/arco/cancelacion-arco.js';
