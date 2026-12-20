import type { EnlaceSitio, MarcoResuelto } from '../models/marco';

const PREFIJO_EXTERNO = 'https://';

/** A una sección de la página que se muestra basta `#ancla`: así baja sin recargar. A otra página, `ruta#ancla`. */
export function hrefDeEnlace(enlace: EnlaceSitio, rutaActual: string | null): string {
  if (enlace.ancla && enlace.ruta === rutaActual) return `#${enlace.ancla}`;
  return enlace.href;
}

export function enlacesPublicados(marco: MarcoResuelto): EnlaceSitio[] {
  return marco.navegacion.filter((enlace) => enlace.publicada);
}

export function esEnlaceExterno(href: string): boolean {
  return href.startsWith(PREFIJO_EXTERNO);
}
