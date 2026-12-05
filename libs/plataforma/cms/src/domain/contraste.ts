/** WCAG 2.1, nivel AA para texto normal. */
export const CONTRASTE_MINIMO_AA = 4.5;

const FORMATO_COLOR = /^#[0-9a-f]{6}$/;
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

function luminanciaRelativa(color: string): number {
  const [rojo, verde, azul] = [1, 3, 5].map((inicio) => canalLineal(Number.parseInt(color.slice(inicio, inicio + 2), 16)));
  return PESO_ROJO * rojo + PESO_VERDE * verde + PESO_AZUL * azul;
}

function canalLineal(valor: number): number {
  const proporcion = valor / MAXIMO_CANAL;
  if (proporcion <= UMBRAL_LINEAL) return proporcion / DIVISOR_LINEAL;
  return ((proporcion + DESPLAZAMIENTO_GAMMA) / DIVISOR_GAMMA) ** EXPONENTE_GAMMA;
}
