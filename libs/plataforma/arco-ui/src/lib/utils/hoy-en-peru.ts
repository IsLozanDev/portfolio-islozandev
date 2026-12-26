import { ZONA_PERU } from './formato-arco';

/** `en-CA` da `YYYY-MM-DD`, el formato de las fechas de día de la API. */
const FORMATO_DIA_PERU = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_PERU, year: 'numeric', month: '2-digit', day: '2-digit' });

/** La fecha de hoy en hora de Perú: la de recepción por defecto y el tope para que no sea futura. */
export function hoyEnPeru(ahora: Date = new Date()): string {
  return FORMATO_DIA_PERU.format(ahora);
}
