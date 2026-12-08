/**
 * Declarados en el manifiesto PLAT: `configurar` y `consultar` desde 1.25.0, `emitir` desde 1.29.0 (spec 51), `pdf`
 * desde 1.31.0 (spec 53), las notas (spec 54) y `entregar` (spec 59) desde 1.34.0, `baja` (spec 55) desde 1.38.0, los
 * del monitor (spec 57) desde 1.42.0 y `registroVentas` (spec 119) desde 1.46.0. `configurar`, `notaCredito`, `baja`,
 * `exportar` y `registroVentas` son sensibles: PermisoGuard exige aal2 (TR-RN-009). `emitir`, `pdf`, `notaDebito` y
 * `entregar` no: la caja emite, imprime y reenvía sin step-up.
 */
export const PERMISOS_FE = {
  configurar: 'plat.fe.configurar',
  consultar: 'plat.fe.consultar',
  emitir: 'plat.fe.emitir',
  pdf: 'plat.fe.pdf',
  notaCredito: 'plat.fe.nota_credito',
  notaDebito: 'plat.fe.nota_debito',
  entregar: 'plat.fe.entregar',
  /** Spec 55: sensible, exige aal2 (TR-RN-009). */
  baja: 'plat.fe.baja',
  /** Spec 57: lista, totales, detalle y descarga de XML y CDR del monitor; alcance SUCURSAL. */
  monitorear: 'plat.fe.monitorear',
  /** Spec 57: reenvío manual de un PENDIENTE_ENVIO; alcance SUCURSAL. */
  reenviar: 'plat.fe.reenviar',
  /** Spec 57: exportación XLSX del monitor; lleva documentos de adquirentes, sensible (aal2). */
  exportar: 'plat.fe.exportar',
  /** Spec 119: registro de ventas en TXT SIRE o XLSX; alcance TENANT, lleva documentos de adquirentes, sensible (aal2). */
  registroVentas: 'plat.fe.registro_ventas',
} as const;

export const PARAMETRO_DIAS_AVISO_CERTIFICADO = 'plat.fe.dias_aviso_certificado';
/** TR-RN-018: total de boleta por encima del cual se exige identificar al adquirente. */
export const PARAMETRO_UMBRAL_BOLETA = 'plat.fe.boleta_monto_identificacion';
/** Spec 56 (manifiesto 1.35.0): días desde la emisión para enviar a SUNAT, por empresa. */
export const PARAMETRO_PLAZO_ENVIO_DIAS = 'plat.fe.plazo_envio_dias';
/** Spec 55 (manifiesto 1.38.0): hora `HH:mm` de Lima del resumen diario, por empresa. */
export const PARAMETRO_RESUMEN_HORA = 'plat.fe.resumen_hora';
/** Spec 55 (manifiesto 1.38.0): días desde la emisión para dar de baja, por empresa. */
export const PARAMETRO_PLAZO_BAJA_DIAS = 'plat.fe.plazo_baja_dias';
