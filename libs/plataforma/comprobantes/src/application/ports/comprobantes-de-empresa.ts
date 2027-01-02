/** SP-20: si la empresa ya emitió, de cualquier tipo y en cualquier estado. En la transacción del llamador. */
export interface ComprobantesDeEmpresa {
  tieneAlguno(empresaId: string): Promise<boolean>;
}
