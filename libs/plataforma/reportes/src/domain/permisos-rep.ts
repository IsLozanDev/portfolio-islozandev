/** Permisos de reportes declarados en el manifiesto PLAT 1.38.0 (spec 80), para `@Permiso`. */
export const PERMISOS_REP = {
  ejecutar: 'plat.reporte.ejecutar',
} as const;

/** Acción de auditoría al ejecutar un reporte con datos personales. */
export const ACCION_EJECUTAR_REPORTE = 'rep.reporte.ejecutar';
