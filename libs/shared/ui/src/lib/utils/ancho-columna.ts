/** Ancho mínimo de una columna redimensionada: deja ver unas letras y el asa. */
export const ANCHO_MINIMO_COLUMNA = 64;
/** Lo que ensancha o angosta cada flecha del teclado sobre el asa. */
export const PASO_ANCHO_COLUMNA = 16;

export interface EstiloAnchoColumna {
  width: string;
  'min-width': string;
  'max-width': string;
}

/** Hacia arriba en píxeles enteros, para que el autoajuste no corte el texto por un decimal, y nunca bajo el mínimo. */
export function limitarAnchoColumna(ancho: number): number {
  return Math.max(ANCHO_MINIMO_COLUMNA, Math.ceil(ancho));
}

/** Descarta los anchos de las columnas que ya no están en la tabla. */
export function anchosDeColumnasVigentes(anchos: ReadonlyMap<string, number>, claves: readonly string[]): ReadonlyMap<string, number> {
  return new Map([...anchos].filter(([clave]) => claves.includes(clave)));
}

/** Ancho fijo para el encabezado y las celdas: el `max-width` en línea le gana al tope de celda de `vit-tabla-compacta`. */
export function estiloDeAnchoColumna(ancho: number): EstiloAnchoColumna {
  const pixeles = `${ancho}px`;
  return { width: pixeles, 'min-width': pixeles, 'max-width': pixeles };
}
