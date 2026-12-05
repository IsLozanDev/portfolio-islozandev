// TR-REP (spec 80): definiciones de reporte desde el manifiesto y ejecución síncrona por /v1/rep.
export { ReportesModule } from './reportes.module.js';
export { ENTIDADES_REP } from './infrastructure/typeorm/entidades.js';
export { PERMISOS_REP } from './domain/permisos-rep.js';
export { MAXIMO_FILAS_SINCRONO } from './domain/limites.js';
export {
  AlcanceTenantRequeridoError,
  DefinicionReporteInvalidaError,
  FiltroInvalidoError,
  ReporteDemasiadoGrandeError,
  ReporteNoEncontradoError,
  SucursalFueraDeAlcanceError,
  VistaSinAislamientoError,
} from './domain/errores.js';

// Registro desde el CLI del manifiesto (apps/api).
export {
  RegistrarDefinicionesReporte,
  type EntradaDefinicionesReporte,
  type ResumenReportes,
} from './application/registrar-definiciones-reporte.js';
export { DefinicionesReporteRepositorioTypeOrm } from './infrastructure/typeorm/definiciones.repositorio.js';
export { InspectorVistasSql } from './infrastructure/typeorm/inspector-vistas.sql.js';
