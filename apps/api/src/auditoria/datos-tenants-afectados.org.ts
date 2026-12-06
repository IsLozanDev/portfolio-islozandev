import type { DatosTenantsAfectados, TenantAfectado } from '@vitrina/plataforma/auditoria';
import type { ConsultaTenants } from '../org/consulta-tenants.js';

/**
 * Razón social y RUC de la empresa principal de cada tenant afectado (spec 63), por `org.tenant_detalle`: lee entre
 * tenants, fuera de la transacción del operador. Un tenant que no existe no viene.
 */
export class DatosTenantsAfectadosOrg implements DatosTenantsAfectados {
  constructor(private readonly consulta: Pick<ConsultaTenants, 'detalle'>) {}

  async buscar(tenantIds: readonly string[]): Promise<TenantAfectado[]> {
    const encontrados: TenantAfectado[] = [];
    for (const tenantId of tenantIds) {
      const detalle = await this.consulta.detalle(tenantId);
      if (!detalle) continue;
      encontrados.push({ id: detalle.id, nombre: detalle.nombre, razonSocial: detalle.empresaPrincipal?.razonSocial ?? null, ruc: detalle.empresaPrincipal?.ruc ?? null });
    }
    return encontrados;
  }
}
