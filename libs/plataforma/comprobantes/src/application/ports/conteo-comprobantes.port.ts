export const CONTEO_COMPROBANTES_PORT = Symbol('ConteoComprobantesPort');

/** El titular de una cancelación ARCO: por su persona en PER o por su documento tal como se emitió. */
export interface AdquirenteBuscado {
  personaId: string | null;
  /** Código interno de TIPO_DOC_IDENTIDAD: `DNI`, `RUC`, `CE`… */
  tipoDocumento: string;
  numero: string;
}

/**
 * Spec 68, TR-RF-090 y TR-RN-022: FE no anonimiza; informa cuántos comprobantes conserva por obligación tributaria.
 * En la transacción del llamador.
 */
export interface ConteoComprobantesPort {
  contarComprobantesDeAdquirente(adquirente: AdquirenteBuscado): Promise<number>;
}
