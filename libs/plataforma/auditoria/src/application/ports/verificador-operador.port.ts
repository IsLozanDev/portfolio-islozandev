/** El actor del contexto debe ser del tenant operador: OPERADOR_REQUERIDO (403). Lo implementa apps/api con org. */
export interface VerificadorOperador {
  exigir(): Promise<void>;
}

export const VERIFICADOR_OPERADOR_AUD = Symbol('VERIFICADOR_OPERADOR_AUD');
