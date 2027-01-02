import type { LlavePublicaEdge } from '@vitrina/shared/contracts';
import type { DataSource } from 'typeorm';
import type { AgenteParaConexion, CodigoUbicado, LecturaSinTenant } from '../../application/ports/lectura-sin-tenant.js';

interface FilaCodigo {
  codigo_id: string;
  tenant_id: string;
  sucursal_id: string;
  opera: boolean;
}

interface FilaConexion {
  tenant_id: string;
  sucursal_id: string;
  llave_publica: LlavePublicaEdge;
  revocado: boolean;
  opera: boolean;
}

/**
 * SQL crudo (regla 11): el ORM no llama funciones `SECURITY DEFINER` de conjunto. Leen entre tenants con dueño
 * `org_lector` y devuelven lo mínimo (db/03j_edge.sql). Sin transacción ni tenant.
 */
export class LecturaSinTenantSql implements LecturaSinTenant {
  constructor(private readonly dataSource: Pick<DataSource, 'query'>) {}

  async codigoPorHash(codigoHash: string): Promise<CodigoUbicado | null> {
    const [fila]: FilaCodigo[] = await this.dataSource.query('SELECT * FROM edge.codigo_por_hash($1)', [codigoHash]);
    return fila ? { codigoId: fila.codigo_id, tenantId: fila.tenant_id, sucursalId: fila.sucursal_id, opera: fila.opera } : null;
  }

  async agenteParaConexion(agenteId: string): Promise<AgenteParaConexion | null> {
    const [fila]: FilaConexion[] = await this.dataSource.query('SELECT * FROM edge.agente_para_conexion($1)', [agenteId]);
    if (!fila) return null;
    return { tenantId: fila.tenant_id, sucursalId: fila.sucursal_id, llavePublica: fila.llave_publica, revocado: fila.revocado, opera: fila.opera };
  }
}
