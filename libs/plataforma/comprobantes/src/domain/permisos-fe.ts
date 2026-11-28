/**
 * Declarados en el manifiesto PLAT: `configurar` y `consultar` desde 1.25.0, `emitir` desde 1.29.0 (spec 51), `pdf`
 * desde 1.31.0 (spec 53), y las notas (spec 54) y `entregar` (spec 59) desde 1.34.0. `configurar` y `notaCredito` son
 * sensibles: PermisoGuard exige aal2 (TR-RN-009). `emitir`, `pdf`, `notaDebito` y `entregar` no: la caja emite, imprime
 * y reenvía sin step-up.
 */
export const PERMISOS_FE = {
  configurar: 'plat.fe.configurar',
  consultar: 'plat.fe.consultar',
  emitir: 'plat.fe.emitir',
  pdf: 'plat.fe.pdf',
  notaCredito: 'plat.fe.nota_credito',
  notaDebito: 'plat.fe.nota_debito',
  entregar: 'plat.fe.entregar',
} as const;

export const PARAMETRO_DIAS_AVISO_CERTIFICADO = 'plat.fe.dias_aviso_certificado';
/** TR-RN-018: total de boleta por encima del cual se exige identificar al adquirente. */
export const PARAMETRO_UMBRAL_BOLETA = 'plat.fe.boleta_monto_identificacion';
/** Spec 56 (manifiesto 1.35.0): días desde la emisión para enviar a SUNAT, por empresa. */
export const PARAMETRO_PLAZO_ENVIO_DIAS = 'plat.fe.plazo_envio_dias';
