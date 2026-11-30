/** Solo ids: el worker relee cada comprobante con el contexto de su tenant y la RLS. */
export interface ComprobanteSinCdr {
  comprobanteId: string;
  tenantId: string;
}

/** fe.comprobantes_sin_cdr (spec 56b), de todos los tenants y fuera de toda transacción. */
export interface ComprobantesSinCdr {
  /** Aceptados sin CDR respondidos antes de `antes`; primero los nunca consultados. */
  pendientes(antes: Date, limite: number): Promise<ComprobanteSinCdr[]>;
}
