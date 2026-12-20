/** Animación ligada al desplazamiento que el editor elige por bloque (84c). Ausente equivale a `ninguna`. */
export type Animacion = 'ninguna' | 'parallax' | 'aparecer';

const ANIMACIONES_APARECER: readonly Animacion[] = ['ninguna', 'aparecer'];

/** Las mismas que acepta la API (`cms/src/domain/bloques/tipos-estaticos.ts`). */
export const ANIMACIONES_POR_TIPO: Readonly<Record<string, readonly Animacion[]>> = {
  hero: ['ninguna', 'parallax'],
  texto: ANIMACIONES_APARECER,
  galeria: ANIMACIONES_APARECER,
  servicios: ANIMACIONES_APARECER,
  testimonios: ANIMACIONES_APARECER,
  mapa: ANIMACIONES_APARECER,
  llamada_accion: ANIMACIONES_APARECER,
};

const CLASE_POR_ANIMACION: Readonly<Record<Animacion, string>> = {
  ninguna: '',
  parallax: 'cms-parallax',
  aparecer: 'cms-aparecer',
};

/** En estos tipos, `aparecer` también inclina cada tarjeta al pasar el cursor. */
const TIPOS_CON_TARJETAS_INCLINABLES = ['servicios', 'testimonios'];
const CLASE_INCLINAR = 'cms-inclinar';

/** Clases de `estilos/movimiento.css` para el bloque. Un valor que el tipo no admite no anima nada. */
export function claseDeAnimacion(tipo: string, animacion: unknown): string {
  const permitidas = ANIMACIONES_POR_TIPO[tipo] ?? [];
  if (!permitidas.includes(animacion as Animacion)) return '';
  const clase = CLASE_POR_ANIMACION[animacion as Animacion];
  const inclinaTarjetas = animacion === 'aparecer' && TIPOS_CON_TARJETAS_INCLINABLES.includes(tipo);
  return inclinaTarjetas ? `${clase} ${CLASE_INCLINAR}` : clase;
}
