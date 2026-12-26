export const RESULTADOS_CANCELACION = ['PENDIENTE', 'ANONIMIZADO', 'BLOQUEADO_LEGAL', 'SIN_DATOS', 'ERROR'] as const;
export type ResultadoCancelacion = (typeof RESULTADOS_CANCELACION)[number];

/** Los que ya no se vuelven a correr: el ejecutor contestó qué hizo con los datos del titular. */
export const RESULTADOS_FINALES = ['ANONIMIZADO', 'BLOQUEADO_LEGAL', 'SIN_DATOS'] as const satisfies readonly ResultadoCancelacion[];
export type ResultadoFinalCancelacion = (typeof RESULTADOS_FINALES)[number];

/** Solo conteos, sin datos personales: `{ contactos: 2, consentimientos_revocados: 3 }`. */
export type DetalleCancelacion = Record<string, number>;

/** Lo que un ejecutor hizo con los datos del titular. */
export interface RespuestaEjecutor {
  resultado: ResultadoFinalCancelacion;
  detalle: DetalleCancelacion | null;
}

export const CANCELACION_SIN_DATOS: RespuestaEjecutor = { resultado: 'SIN_DATOS', detalle: null };
/** Un ejecutor que hizo una parte y no pudo terminar (NOT pasado del tope de lotes): lo hecho queda y el reintento sigue. */
export const CANCELACION_CON_ERROR = { resultado: 'ERROR' } as const;
export type ResultadoIntentoCancelacion = RespuestaEjecutor | typeof CANCELACION_CON_ERROR;

/** Lo que un ejecutor de plataforma hizo con los datos del titular (aud.cancelacion_arco). */
export interface EjecucionCancelacion {
  solicitudId: string;
  /** Código en mayúsculas del componente: `PER`, `NOT`, `FE`. */
  ejecutor: string;
  resultado: ResultadoCancelacion;
  detalle: DetalleCancelacion | null;
  ejecutadoEn: Date | null;
  intentos: number;
}

export function esFinal(ejecucion: Pick<EjecucionCancelacion, 'resultado'>): boolean {
  return (RESULTADOS_FINALES as readonly ResultadoCancelacion[]).includes(ejecucion.resultado);
}

/** El intento siguiente de un ejecutor: conserva la cuenta de intentos del anterior. */
export function ejecucionIntentada(
  identidad: Pick<EjecucionCancelacion, 'solicitudId' | 'ejecutor'>,
  previa: EjecucionCancelacion | undefined,
  intento: ResultadoIntentoCancelacion,
  ahora: Date,
): EjecucionCancelacion {
  const fallo = intento.resultado === 'ERROR';
  return {
    solicitudId: identidad.solicitudId,
    ejecutor: identidad.ejecutor,
    resultado: intento.resultado,
    detalle: fallo ? null : intento.detalle,
    ejecutadoEn: fallo ? null : ahora,
    intentos: (previa?.intentos ?? 0) + 1,
  };
}

/** La cancelación termina cuando todos los ejecutores dieron un resultado final. */
export function cancelacionCompleta(ejecuciones: readonly Pick<EjecucionCancelacion, 'resultado'>[]): boolean {
  return ejecuciones.every(esFinal);
}
