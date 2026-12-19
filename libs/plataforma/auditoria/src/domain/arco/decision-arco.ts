import type { DerechoArco } from './derechos-arco.js';

/** Lo que el responsable de datos decide sobre el pedido (TR-RF-089). */
export const DECISIONES_ARCO = ['PROCEDE', 'PROCEDE_PARCIAL', 'IMPROCEDENTE'] as const;
export type DecisionArco = (typeof DECISIONES_ARCO)[number];

/** Los mismos topes que las columnas `fundamento` y `prorroga_justificacion` (db/02s_aud_arco_atencion.sql). */
export const LONGITUD_MINIMA_FUNDAMENTO = 20;
export const LONGITUD_MAXIMA_FUNDAMENTO = 2000;
export const LONGITUD_MINIMA_JUSTIFICACION_PRORROGA = 20;
export const LONGITUD_MAXIMA_JUSTIFICACION_PRORROGA = 2000;

/** Derechos cuyo cambio se hace en los sistemas antes de responder. ACCESO solo compila y responde. */
const DERECHOS_CON_EJECUCION: readonly DerechoArco[] = ['RECTIFICACION', 'OPOSICION', 'CANCELACION'];

export function pasaPorEjecucion(derecho: DerechoArco): boolean {
  return DERECHOS_CON_EJECUCION.includes(derecho);
}

/** IMPROCEDENTE cierra la solicitud en el mismo paso: no hay nada que ejecutar ni compilar. */
export function esFavorable(decision: DecisionArco): boolean {
  return decision !== 'IMPROCEDENTE';
}
