/** Todos son sensibles: toda la API de /v1/aud/arco exige aal2 (spec 64); cancelar, además, MFA reciente (spec 68). */
export const PERMISOS_ARCO_UI = {
  registrar: 'plat.arco.registrar',
  atender: 'plat.arco.atender',
  cancelar: 'plat.arco.cancelar',
} as const;
