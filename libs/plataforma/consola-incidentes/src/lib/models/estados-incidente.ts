import type { TonoEstado } from '@vitrina/shared/ui';

/** Los mismos que el CHECK de aud.incidente.estado (spec 63). */
export const ESTADOS_INCIDENTE = ['BORRADOR', 'ABIERTO', 'NOTIFICADO', 'NOTIFICADO_FUERA_DE_PLAZO', 'DESCARTADO', 'CERRADO'] as const;
export type EstadoIncidente = (typeof ESTADOS_INCIDENTE)[number];

/** Los que todavía piden algo al operador: la lista los muestra primero. */
export const ESTADOS_ACTIVOS: readonly EstadoIncidente[] = ['BORRADOR', 'ABIERTO'];
/** Ya se notificó a la ANPD: se actualizan medidas y se cierra. */
export const ESTADOS_NOTIFICADOS: readonly EstadoIncidente[] = ['NOTIFICADO', 'NOTIFICADO_FUERA_DE_PLAZO'];

export const TONOS_ESTADO_INCIDENTE: Readonly<Record<EstadoIncidente, TonoEstado>> = {
  BORRADOR: 'neutro',
  ABIERTO: 'advertencia',
  NOTIFICADO: 'info',
  NOTIFICADO_FUERA_DE_PLAZO: 'info',
  DESCARTADO: 'neutro',
  CERRADO: 'exito',
};

export const ETIQUETAS_ESTADO_INCIDENTE: Readonly<Record<EstadoIncidente, string>> = {
  BORRADOR: 'Borrador',
  ABIERTO: 'Abierto',
  NOTIFICADO: 'Notificado',
  NOTIFICADO_FUERA_DE_PLAZO: 'Notificado fuera de plazo',
  DESCARTADO: 'Descartado',
  CERRADO: 'Cerrado',
};

export const ORIGENES_INCIDENTE = ['MANUAL', 'INTEGRIDAD'] as const;
export type OrigenIncidente = (typeof ORIGENES_INCIDENTE)[number];

export const ETIQUETAS_ORIGEN_INCIDENTE: Readonly<Record<OrigenIncidente, string>> = {
  MANUAL: 'Registro manual',
  INTEGRIDAD: 'Verificación de integridad',
};
