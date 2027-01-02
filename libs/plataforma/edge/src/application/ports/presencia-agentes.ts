export const RESULTADOS_RENOVACION = { vigente: 'VIGENTE', reemplazada: 'REEMPLAZADA' } as const;
export type ResultadoRenovacion = (typeof RESULTADOS_RENOVACION)[keyof typeof RESULTADOS_RENOVACION];

/** Qué conexión tiene cada agente, compartido entre réplicas. Todas fallan si Redis no responde. */
export interface PresenciaAgentes {
  /** Anota la conexión y devuelve la que había, si era otra. */
  tomar(agenteId: string, conexionId: string): Promise<string | null>;
  renovar(agenteId: string, conexionId: string): Promise<ResultadoRenovacion>;
  /** Solo borra la presencia si sigue siendo de esta conexión. */
  soltar(agenteId: string, conexionId: string): Promise<void>;
  /** Cuáles de estos agentes tienen conexión. */
  presentes(agenteIds: readonly string[]): Promise<ReadonlySet<string>>;
}
