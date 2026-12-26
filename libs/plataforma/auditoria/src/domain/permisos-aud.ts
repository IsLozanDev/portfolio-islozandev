/**
 * Permisos de auditoría declarados en el manifiesto PLAT, para `@Permiso`: consultar y exportar desde 1.14.0 (spec 20b);
 * los incidentes de seguridad de datos desde 1.41.0 (spec 63), sensible y solo del tenant operador; las solicitudes
 * ARCO desde 1.45.0 (spec 64), ambos sensibles; la ejecución de una cancelación desde la versión siguiente (spec 68),
 * sensible.
 */
export const PERMISOS_AUD = {
  consultar: 'plat.auditoria.consultar',
  exportar: 'plat.auditoria.exportar',
  gestionarIncidentes: 'plat.incidente.gestionar',
  registrarArco: 'plat.arco.registrar',
  atenderArco: 'plat.arco.atender',
  cancelarArco: 'plat.arco.cancelar',
} as const;
