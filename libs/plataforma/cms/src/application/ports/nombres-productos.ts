/** Nombre comercial de un producto (SazónPOS, PsicoAgenda), leído de SEG en la transacción activa (spec 83b). */
export interface NombresProductos {
  /** Sin nombre registrado, el código. */
  nombreDe(productoCodigo: string): Promise<string>;
}
