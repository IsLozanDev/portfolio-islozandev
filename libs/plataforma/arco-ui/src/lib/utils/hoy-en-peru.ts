import { ZONA_PERU } from './formato-arco';

/** `en-CA` da `YYYY-MM-DD`, el formato de las fechas de día de la API. */
const FORMATO_DIA_PERU = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_PERU, year: 'numeric', month: '2-digit', day: '2-digit' });

/** La fecha de hoy en hora de Perú: la de recepción por defecto y el tope para que no sea futura. */
export function hoyEnPeru(ahora: Date = new Date()): string {
  return FORMATO_DIA_PERU.format(ahora);
}

const LARGO_ANIO = 4;

/** El año en curso en Perú: la noche del 31 de diciembre todavía no es el siguiente. */
export function anioActualEnPeru(ahora: Date = new Date()): number {
  return Number(hoyEnPeru(ahora).slice(0, LARGO_ANIO));
}
