/** Lo que el informe ANPD muestra de cada tenant afectado. */
export interface TenantAfectado {
  id: string;
  nombre: string;
  razonSocial: string | null;
  ruc: string | null;
}

/** Datos de los tenants afectados, leídos de ORG entre tenants. Lo implementa apps/api: auditoria no importa org (PL-10). */
export interface DatosTenantsAfectados {
  /** Los que existen, en el orden pedido; los que no existen no vienen. */
  buscar(tenantIds: readonly string[]): Promise<TenantAfectado[]>;
}

export const DATOS_TENANTS_AFECTADOS = Symbol('DATOS_TENANTS_AFECTADOS');
