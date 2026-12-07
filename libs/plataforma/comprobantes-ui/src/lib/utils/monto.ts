import type { Moneda } from '../models/estado-comprobante';

const SIMBOLO_MONEDA: Readonly<Record<Moneda, string>> = { PEN: 'S/', USD: 'US$' };
const SEPARADOR_MILES = ' ';
export const SEPARADOR_DECIMAL = ',';
const MILES = /\B(?=(\d{3})+(?!\d))/g;

/** `1284` → `1 284`, como en el canvas. */
export function conSeparadorMiles(entero: number | string): string {
  return String(entero).replace(MILES, SEPARADOR_MILES);
}

/** Monto decimal de la API (`1416.00`) como en el canvas y la representación impresa: `S/ 1 416,00`. */
export function formatoMonto(total: string, moneda: Moneda): string {
  const [entero, decimales] = total.split('.');
  const importe = decimales === undefined ? conSeparadorMiles(entero) : `${conSeparadorMiles(entero)}${SEPARADOR_DECIMAL}${decimales}`;
  return `${SIMBOLO_MONEDA[moneda]} ${importe}`;
}
