export { AUDITORIA, type AuditoriaPort } from './application/ports/auditoria.port.js';
export { AuditoriaModule } from './auditoria.module.js';
export { ENTIDADES_AUDITORIA } from './infrastructure/typeorm/entidades.js';
export { ENTIDADES_INCIDENTES } from './infrastructure/typeorm/entidades-incidente.js';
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
export { EVENTOS_AUD, type IncidentePorVencer, type IncidenteRegistrado, type IntegridadRota } from './domain/eventos.js';
export { ESQUEMAS_AUD, registrarEsquemasAud } from './infrastructure/event-schemas.js';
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
