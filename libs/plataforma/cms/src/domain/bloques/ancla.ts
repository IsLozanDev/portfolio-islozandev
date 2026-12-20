import { BloqueInvalidoError } from '../errores.js';

/** Minúsculas y dígitos separados por un guion, sin guion al borde: el `id` de la sección en el sitio. */
export const PATRON_ANCLA = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ANCLA_MAXIMA = 40;
const CAMPO_ANCLA = 'ancla';

export function esAnclaValida(ancla: string): boolean {
  return ancla.length <= ANCLA_MAXIMA && PATRON_ANCLA.test(ancla);
}

/** Opcional: sin `ancla` devuelve `undefined`. No se normaliza: `Carta` es un error, no `carta`. */
export function exigirAncla(ancla: unknown, indice: number): string | undefined {
  if (ancla === undefined) return undefined;
  if (typeof ancla !== 'string' || !esAnclaValida(ancla)) {
    throw new BloqueInvalidoError(
      indice,
      CAMPO_ANCLA,
      `de 1 a ${ANCLA_MAXIMA} minúsculas y dígitos separados por un guion, sin espacios ni guion al borde`,
    );
  }
  return ancla;
}

/** El error va en el segundo bloque que repite el ancla. */
export function exigirAnclasUnicas(bloques: readonly { ancla?: string }[]): void {
  const vistas = new Set<string>();
  for (const [indice, { ancla }] of bloques.entries()) {
    if (ancla === undefined) continue;
    if (vistas.has(ancla)) throw new BloqueInvalidoError(indice, CAMPO_ANCLA, `«${ancla}» ya la usa otro bloque de la página`);
    vistas.add(ancla);
  }
}
