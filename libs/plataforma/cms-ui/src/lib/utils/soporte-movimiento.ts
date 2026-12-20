const CONDICION_LINEAS_DE_TIEMPO = 'animation-timeline: view()';

/** Si el navegador anima con el desplazamiento (84c): sin soporte, `cms-render` muestra la página quieta. */
export function navegadorAnimaPorDesplazamiento(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports(CONDICION_LINEAS_DE_TIEMPO);
}
