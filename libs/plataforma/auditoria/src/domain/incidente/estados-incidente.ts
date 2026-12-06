export const ESTADOS_INCIDENTE = ['BORRADOR', 'ABIERTO', 'DESCARTADO', 'NOTIFICADO', 'NOTIFICADO_FUERA_DE_PLAZO', 'CERRADO'] as const;
export type EstadoIncidente = (typeof ESTADOS_INCIDENTE)[number];

export const ORIGENES_INCIDENTE = ['MANUAL', 'INTEGRIDAD'] as const;
export type OrigenIncidente = (typeof ORIGENES_INCIDENTE)[number];

/** Ley 29733 y D.S. 016-2024-JUS: 48 h corridas desde que se conoce el incidente para notificar a la ANPD. */
export const PLAZO_NOTIFICACION_HORAS = 48;

/** Horas desde la fecha de conocimiento en que sale cada alerta: quedan 24, quedan 8 (TR-CA-224) y venció. */
export const UMBRALES_ALERTA_HORAS = [24, 40, 48] as const;
export type UmbralAlerta = (typeof UMBRALES_ALERTA_HORAS)[number];

/** Los mismos topes que las columnas de aud.incidente (db/02o_aud_incidentes.sql). */
export const LONGITUD_MAXIMA_DESCRIPCION = 4000;
export const LONGITUD_MAXIMA_MEDIDAS = 4000;
export const LONGITUD_MAXIMA_JUSTIFICACION = 2000;
export const LONGITUD_MAXIMA_MOTIVO_DESCARTE = 2000;

/** Estados en que el incidente ya no admite cambios. */
export const ESTADOS_FINALES: readonly EstadoIncidente[] = ['DESCARTADO', 'CERRADO'];
/** Estados desde los que se cierra: ya se notificó a la ANPD. */
export const ESTADOS_NOTIFICADOS: readonly EstadoIncidente[] = ['NOTIFICADO', 'NOTIFICADO_FUERA_DE_PLAZO'];
