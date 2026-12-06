/** Id del tenant operador (ORG_TENANT_OPERADOR), donde viven los incidentes. Lo implementa apps/worker con org. */
export interface TenantOperador {
  id(): Promise<string>;
}

export const TENANT_OPERADOR = Symbol('TENANT_OPERADOR');

/** Corre `trabajo` con el contexto y la RLS de otro tenant, en la transacción activa si la hay. */
export type EjecutarEnTenant = <T>(tenantId: string, trabajo: () => Promise<T>) => Promise<T>;
