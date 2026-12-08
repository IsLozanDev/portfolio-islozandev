import type { DerechoArco, UmbralAlertaArco } from './derechos-arco.js';

/**
 * Plazos legales en días hábiles (TR-RN-029), como parámetros CFG no editables por el tenant: el SRS pide
 * verificarlos contra el D.S. 016-2024-JUS y así se corrigen sin despliegue.
 */
export const PARAMETROS_PLAZO_ARCO = {
  acceso: 'plat.arco.dias_acceso',
  otros: 'plat.arco.dias_otros',
} as const;
export type ParametroPlazoArco = (typeof PARAMETROS_PLAZO_ARCO)[keyof typeof PARAMETROS_PLAZO_ARCO];

const PORCENTAJE_TOTAL = 100;

/** Las fechas `YYYY-MM-DD` del plazo, calculadas al registrar y copiadas a la solicitud. */
export interface PlazoArco {
  diasHabiles: number;
  venceEn: string;
  alerta50En: string;
  alerta80En: string;
}

/** ACCESO tiene su propio plazo; rectificación, cancelación y oposición comparten el otro. */
export function parametroDePlazo(derecho: DerechoArco): ParametroPlazoArco {
  return derecho === 'ACCESO' ? PARAMETROS_PLAZO_ARCO.acceso : PARAMETROS_PLAZO_ARCO.otros;
}

/** Día hábil del plazo en que sale la alerta: el 50 % de 20 es el día 10, el 80 % de 10 es el día 8. */
export function diaHabilDeAlerta(diasHabiles: number, umbral: UmbralAlertaArco): number {
  return Math.ceil((diasHabiles * umbral) / PORCENTAJE_TOTAL);
}

/** Días hábiles que quedan el día de la alerta (TR-CA-220: una rectificación en su día 8 de 10 tiene 2). */
export function diasRestantesEnAlerta(diasHabiles: number, umbral: UmbralAlertaArco): number {
  return diasHabiles - diaHabilDeAlerta(diasHabiles, umbral);
}

export function fechaDeAlerta(plazo: PlazoArco, umbral: UmbralAlertaArco): string {
  return umbral === 50 ? plazo.alerta50En : plazo.alerta80En;
}
