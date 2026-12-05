/** Solo ids: el worker relee con el contexto del tenant y la RLS. */
export interface EmisorConResumenPendiente {
  tenantId: string;
  emisorId: string;
  empresaId: string;
}

/** fe.emisores_con_resumen_pendiente (spec 55), de todos los tenants y fuera de toda transacción. */
export interface EmisoresConResumenPendiente {
  listar(): Promise<EmisorConResumenPendiente[]>;
}
