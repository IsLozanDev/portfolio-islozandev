/**
 * Permisos de auditoría declarados en el manifiesto PLAT, para `@Permiso`: consultar y exportar desde 1.14.0 (spec 20b);
 * los incidentes de seguridad de datos desde 1.41.0 (spec 63), sensible y solo del tenant operador.
 */
export const PERMISOS_AUD = {
  consultar: 'plat.auditoria.consultar',
  exportar: 'plat.auditoria.exportar',
  gestionarIncidentes: 'plat.incidente.gestionar',
} as const;
