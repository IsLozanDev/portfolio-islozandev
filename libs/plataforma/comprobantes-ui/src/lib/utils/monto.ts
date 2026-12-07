import type { Moneda } from '../models/estado-comprobante';

const SIMBOLO_MONEDA: Readonly<Record<Moneda, string>> = { PEN: 'S/', USD: 'US$' };
const SEPARADOR_MILES = ' ';
export const SEPARADOR_DECIMAL = ',';
const MILES = /\B(?=(\d{3})+(?!\d))/g;
/** Como lo escribe el usuario o lo devuelve la API: `40,5`, `22.0000`, `290`. */
const DECIMAL_NO_NEGATIVO = /^(\d+)(?:[.,](\d+))?$/;
const BASE = 10n;
const DOS = 2n;

/** Montos a 2 decimales; cantidades, valores unitarios y tasas a 4 (como `dinero.ts` del back). */
export const ESCALA_MONTO = 2;
export const ESCALA_UNITARIO = 4;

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

/** Quita los ceros finales sin bajar de `minimo` decimales: `8.0000` → `8` (mínimo 0), `22.0000` → `22.00` (mínimo 2). */
export function recortarDecimales(texto: string, minimo: number): string {
  const [entero, decimales = ''] = texto.split('.');
  const recortados = decimales.replace(/0+$/, '').padEnd(minimo, '0');
  return recortados ? `${entero}.${recortados}` : entero;
}

/** La cantidad de una línea como la lee el usuario: `8.0000` → `8`, `2.5000` → `2,5`. */
export function formatoCantidad(cantidad: string): string {
  return recortarDecimales(cantidad, 0).replace('.', SEPARADOR_DECIMAL);
}

/** La tasa como porcentaje: `0.1800` → `18`, `0.1050` → `10,5`. */
export function formatoPorcentaje(tasa: string): string {
  const porcentaje = deUnidades(aUnidades(tasa, ESCALA_UNITARIO) ?? 0n, ESCALA_MONTO);
  return formatoCantidad(porcentaje);
}

/**
 * El decimal en unidades de 10^-escala (`51.92` en escala 2 son 5192n), sin coma flotante; null si no es un decimal
 * no negativo con hasta `escala` decimales.
 */
export function aUnidades(texto: string, escala: number): bigint | null {
  const partes = DECIMAL_NO_NEGATIVO.exec(texto.trim());
  if (!partes) return null;
  const [, enteros, decimales = ''] = partes;
  if (decimales.length > escala) return null;
  return BigInt(enteros + decimales.padEnd(escala, '0'));
}

/** `5192n` en escala 2 → `51.92`, como lo envía y lo devuelve la API. */
export function deUnidades(unidades: bigint, escala: number): string {
  const digitos = unidades.toString().padStart(escala + 1, '0');
  return `${digitos.slice(0, -escala)}.${digitos.slice(-escala)}`;
}

/** Producto exacto llevado a `escala` con redondeo mitad hacia arriba, la regla TR-RN-021 del back. */
export function multiplicarRedondeando(primero: bigint, escalaPrimero: number, segundo: bigint, escalaSegundo: number, escala: number): bigint {
  const divisor = BASE ** BigInt(escalaPrimero + escalaSegundo - escala);
  const producto = primero * segundo;
  const cociente = producto / divisor;
  return (producto % divisor) * DOS >= divisor ? cociente + 1n : cociente;
}
