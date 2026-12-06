// La misma fórmula que `cms/src/domain/contraste.ts`: el back decide al guardar, esto solo advierte en vivo.

/** WCAG 2.1, nivel AA para texto normal. */
export const CONTRASTE_MINIMO_AA = 4.5;
/** El fondo del sitio público: el primario se usa en enlaces y títulos sobre él. */
export const FONDO_SITIO = '#ffffff';
export const TEXTO_CLARO = '#ffffff';
export const TEXTO_OSCURO = '#000000';

const FORMATO_COLOR = /^#[0-9a-fA-F]{6}$/;
const MAXIMO_CANAL = 255;
const UMBRAL_LINEAL = 0.03928;
const DIVISOR_LINEAL = 12.92;
const DESPLAZAMIENTO_GAMMA = 0.055;
const DIVISOR_GAMMA = 1.055;
const EXPONENTE_GAMMA = 2.4;
const PESO_ROJO = 0.2126;
const PESO_VERDE = 0.7152;
const PESO_AZUL = 0.0722;
const LUMINANCIA_AMBIENTE = 0.05;
const INICIOS_CANALES = [1, 3, 5];
const LONGITUD_CANAL = 2;
const BASE_HEXADECIMAL = 16;

export function esColorValido(color: string): boolean {
  return FORMATO_COLOR.test(color);
}

/** Razón de contraste entre dos colores `#rrggbb`, de 1 a 21. */
export function contraste(colorA: string, colorB: string): number {
  const luminanciaA = luminanciaRelativa(colorA);
  const luminanciaB = luminanciaRelativa(colorB);
  const clara = Math.max(luminanciaA, luminanciaB);
  const oscura = Math.min(luminanciaA, luminanciaB);
  return (clara + LUMINANCIA_AMBIENTE) / (oscura + LUMINANCIA_AMBIENTE);
}

/** Blanco o negro, el que más contraste tenga sobre el color (texto de los botones de la vista previa). */
export function textoLegibleSobre(color: string): string {
  return contraste(color, TEXTO_CLARO) >= contraste(color, TEXTO_OSCURO) ? TEXTO_CLARO : TEXTO_OSCURO;
}

/** Contraste del primario contra el fondo blanco si no llega a AA; null si llega o el color no es válido. */
export function contrasteInsuficiente(colorPrimario: string): number | null {
  if (!esColorValido(colorPrimario)) return null;
  const obtenido = contraste(colorPrimario, FONDO_SITIO);
  return obtenido < CONTRASTE_MINIMO_AA ? obtenido : null;
}

function luminanciaRelativa(color: string): number {
  const [rojo, verde, azul] = INICIOS_CANALES.map((inicio) =>
    canalLineal(Number.parseInt(color.slice(inicio, inicio + LONGITUD_CANAL), BASE_HEXADECIMAL)),
  );
  return PESO_ROJO * rojo + PESO_VERDE * verde + PESO_AZUL * azul;
}

function canalLineal(valor: number): number {
  const proporcion = valor / MAXIMO_CANAL;
  if (proporcion <= UMBRAL_LINEAL) return proporcion / DIVISOR_LINEAL;
  return ((proporcion + DESPLAZAMIENTO_GAMMA) / DIVISOR_GAMMA) ** EXPONENTE_GAMMA;
}
