/**
 * Los mismos que el CHECK de fe.reintento_envio.ultimo_resultado: los resultados de envío que no son finales.
 * `YA_REGISTRADO` (spec 56b): la consulta del CDR no respondió; el reintento vuelve a enviar y a consultar.
 */
export const RESULTADOS_REINTENTABLES = ['ERROR_TECNICO', 'CREDENCIAL_INVALIDA', 'NO_ENVIADO', 'YA_REGISTRADO'] as const;
export type ResultadoReintentable = (typeof RESULTADOS_REINTENTABLES)[number];

/** El calendario del SRS (TR-RF-060): a los 1, 5, 15 y 60 min del último intento, y después cada hora. */
export const ESPERAS_ERROR_TECNICO_MIN = [1, 5, 15, 60] as const;
export const ESPERA_HORARIA_MIN = 60;
const MILISEGUNDOS_POR_MINUTO = 60_000;

export function esResultadoReintentable(resultado: string): resultado is ResultadoReintentable {
  return (RESULTADOS_REINTENTABLES as readonly string[]).includes(resultado);
}

/**
 * Espera antes del siguiente intento. `intentosEnCalendario` cuenta los fallos ya registrados en el calendario (1 al
 * entrar). Credencial inválida y no enviado esperan siempre una hora: piden que el administrador corrija la
 * configuración. Ya registrado también: el comprobante llegó y la consulta (solo en producción) no tiene apuro.
 */
export function esperaMinutos(resultado: ResultadoReintentable, intentosEnCalendario: number): number {
  if (resultado !== 'ERROR_TECNICO') return ESPERA_HORARIA_MIN;
  return ESPERAS_ERROR_TECNICO_MIN[intentosEnCalendario - 1] ?? ESPERA_HORARIA_MIN;
}

export function proximoIntento(resultado: ResultadoReintentable, intentosEnCalendario: number, ahora: Date): Date {
  return new Date(ahora.getTime() + esperaMinutos(resultado, intentosEnCalendario) * MILISEGUNDOS_POR_MINUTO);
}
