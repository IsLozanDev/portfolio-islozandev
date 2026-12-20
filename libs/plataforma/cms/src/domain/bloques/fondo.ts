import { BloqueInvalidoError } from '../errores.js';

/** Los fondos que salen de la marca del sitio (84e). La misma lista vive en `cms-render/models/fondo.ts`. */
export const FONDOS_MARCA = ['ninguno', 'suave', 'primario', 'secundario'] as const;
export type FondoMarca = (typeof FONDOS_MARCA)[number];
/** Un fondo de la marca o un color propio `#rrggbb` en minúsculas. */
export type FondoBloque = FondoMarca | `#${string}`;

export const FORMATO_COLOR_PROPIO = /^#[0-9a-fA-F]{6}$/;
const CAMPO_FONDO = 'fondo';

export function esFondoMarca(valor: string): valor is FondoMarca {
  return (FONDOS_MARCA as readonly string[]).includes(valor);
}

/** Opcional: sin `fondo` devuelve `undefined` y el bloque usa el de su tipo. El color propio se guarda en minúsculas. */
export function exigirFondo(fondo: unknown, indice: number): FondoBloque | undefined {
  if (fondo === undefined) return undefined;
  if (typeof fondo === 'string' && esFondoMarca(fondo)) return fondo;
  if (typeof fondo === 'string' && FORMATO_COLOR_PROPIO.test(fondo)) return fondo.toLowerCase() as FondoBloque;
  throw new BloqueInvalidoError(indice, CAMPO_FONDO, `debe ser ${FONDOS_MARCA.join(', ')} o un color #rrggbb`);
}
