import type { Incidente } from '../../domain/incidente/incidente.js';
import type { DatosTenantsAfectados, TenantAfectado } from '../ports/datos-tenants-afectados.port.js';
import { incidenteExistente } from './dependencias-incidentes.js';
import type { DependenciasConsultaIncidentes } from './listar-incidentes.js';

export interface DependenciasConsultarIncidente extends DependenciasConsultaIncidentes {
  tenantsAfectados: DatosTenantsAfectados;
}

/** Razón social y RUC nulos si el tenant ya no existe en ORG. */
export interface TenantDelIncidente {
  id: string;
  razonSocial: string | null;
  ruc: string | null;
}

export interface IncidenteConsultado {
  incidente: Incidente;
  tenants: TenantDelIncidente[];
}

/** Detalle con tenants afectados (razón social y RUC, spec 66) y alertas emitidas. */
export class ConsultarIncidente {
  constructor(private readonly dependencias: DependenciasConsultarIncidente) {}

  async ejecutar(id: string): Promise<IncidenteConsultado> {
    const { unidadDeTrabajo, verificador, repositorio, tenantsAfectados } = this.dependencias;
    await verificador.exigir();
    const incidente = await unidadDeTrabajo.run(() => incidenteExistente(repositorio, id));
    const encontrados = await tenantsAfectados.buscar(incidente.datos.tenantsAfectados);
    return { incidente, tenants: incidente.datos.tenantsAfectados.map((tenantId) => tenantDelIncidente(tenantId, encontrados)) };
  }
}

function tenantDelIncidente(tenantId: string, encontrados: readonly TenantAfectado[]): TenantDelIncidente {
  const encontrado = encontrados.find((tenant) => tenant.id === tenantId);
  return { id: tenantId, razonSocial: encontrado?.razonSocial ?? null, ruc: encontrado?.ruc ?? null };
}
