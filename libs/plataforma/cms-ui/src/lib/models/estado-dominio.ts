import type { TonoEstado } from '@vitrina/shared/ui';

/** Los mismos que el CHECK de cms.dominio.estado. */
export const ESTADOS_DOMINIO = ['PENDIENTE_DNS', 'VERIFICADO', 'ACTIVO', 'ERROR', 'RETIRADO'] as const;
export type EstadoDominio = (typeof ESTADOS_DOMINIO)[number];
/** La API solo devuelve los vigentes en el sitio; `RETIRADO` solo como respuesta de «Retirar». */
export type EstadoDominioVigente = Exclude<EstadoDominio, 'RETIRADO'>;

export const TONOS_ESTADO_DOMINIO: Record<EstadoDominioVigente, TonoEstado> = {
  ACTIVO: 'exito',
  VERIFICADO: 'info',
  PENDIENTE_DNS: 'advertencia',
  ERROR: 'error',
};

export const ETIQUETAS_ESTADO_DOMINIO: Record<EstadoDominioVigente, string> = {
  ACTIVO: 'Activo',
  VERIFICADO: 'Verificado, emitiendo certificado',
  PENDIENTE_DNS: 'Pendiente de DNS',
  ERROR: 'Error de verificación',
};

/** En estos estados se puede «Verificar ahora» (el back los reinicia a `PENDIENTE_DNS`). */
export const ESTADOS_VERIFICABLES: readonly EstadoDominio[] = ['PENDIENTE_DNS', 'ERROR'];
