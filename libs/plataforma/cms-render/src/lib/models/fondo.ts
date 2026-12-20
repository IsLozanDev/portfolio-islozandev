/** Los fondos que salen de la marca del sitio (84e). La misma lista que acepta la API (`cms/src/domain/bloques/fondo.ts`). */
export const FONDOS_MARCA = ['ninguno', 'suave', 'primario', 'secundario'] as const;
export type FondoMarca = (typeof FONDOS_MARCA)[number];
/** Un fondo de la marca o un color propio `#rrggbb`. */
export type FondoBloque = FondoMarca | `#${string}`;

/** Lo que cada tipo traía fijo en su CSS antes del 84e: un bloque sin `fondo` se ve igual que antes. */
export const FONDO_POR_TIPO: Readonly<Partial<Record<string, FondoMarca>>> = {
  hero: 'suave',
  cinta: 'primario',
  llamada_accion: 'secundario',
};
export const FONDO_SIN_TIPO: FondoMarca = 'ninguno';

const PREFIJO_CLASE_FONDO = 'cms-fondo-';
const CLASE_FONDO_PROPIO = `${PREFIJO_CLASE_FONDO}propio`;

export function fondoDelTipo(tipo: string): FondoMarca {
  return FONDO_POR_TIPO[tipo] ?? FONDO_SIN_TIPO;
}

export function fondoDeBloque(bloque: { tipo: string; fondo?: FondoBloque }): FondoBloque {
  return bloque.fondo ?? fondoDelTipo(bloque.tipo);
}

export function esFondoPropio(fondo: FondoBloque): fondo is `#${string}` {
  return !(FONDOS_MARCA as readonly string[]).includes(fondo);
}

/** Clase de la sección en `pagina.component.css`. Con color propio, las variables van en línea (`variablesFondo`). */
export function claseDeFondo(fondo: FondoBloque): string {
  return esFondoPropio(fondo) ? CLASE_FONDO_PROPIO : `${PREFIJO_CLASE_FONDO}${fondo}`;
}
