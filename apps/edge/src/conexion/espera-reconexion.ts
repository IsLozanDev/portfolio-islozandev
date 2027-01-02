const ESPERA_MINIMA_MS = 1_000;
export const ESPERA_MAXIMA_MS = 60_000;
/** Con 2^6 segundos ya se pasa del máximo. */
const EXPONENTE_MAXIMO = 6;

/** Crece con los intentos fallidos y varía al azar, para que los equipos no vuelvan todos a la vez tras un despliegue. */
export function esperaReconexion(intentosFallidos: number, azar: () => number = Math.random): number {
  const tope = Math.min(ESPERA_MAXIMA_MS, ESPERA_MINIMA_MS * 2 ** Math.min(intentosFallidos, EXPONENTE_MAXIMO));
  return Math.round(ESPERA_MINIMA_MS + azar() * (tope - ESPERA_MINIMA_MS));
}
