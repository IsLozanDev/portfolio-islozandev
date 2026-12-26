/** El mismo tope inferior que valida la API (spec 65). */
export const ANIO_MINIMO_CUMPLIMIENTO = 2000;

const PATRON_ANIO = /^\d{4}$/;

/** El `?anio` de la URL si es un año entre 2000 y el actual; si no, el actual. */
export function anioValido(texto: string | null | undefined, anioActual: number): number {
  if (!texto || !PATRON_ANIO.test(texto)) return anioActual;
  const anio = Number(texto);
  if (anio < ANIO_MINIMO_CUMPLIMIENTO || anio > anioActual) return anioActual;
  return anio;
}
