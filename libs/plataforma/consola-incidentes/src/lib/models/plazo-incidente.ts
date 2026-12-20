/** Ley 29733 y D.S. 016-2024-JUS: 48 h corridas desde la fecha de conocimiento para notificar a la ANPD. */
export const PLAZO_NOTIFICACION_HORAS = 48;

/** Con estas horas restantes o menos el chip pasa a advertencia y a error: las mismas de las alertas del spec 63 (24 y 40 h). */
export const UMBRAL_ADVERTENCIA_HORAS = 24;
export const UMBRAL_ERROR_HORAS = 8;

export const MILISEGUNDOS_POR_HORA = 3_600_000;
export const MILISEGUNDOS_POR_MINUTO = 60_000;
