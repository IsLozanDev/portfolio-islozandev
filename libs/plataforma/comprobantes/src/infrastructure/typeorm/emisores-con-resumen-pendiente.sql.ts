import type { EmisorConResumenPendiente, EmisoresConResumenPendiente } from '../../application/ports/emisores-con-resumen-pendiente.js';
import type { EjecutorSql } from './certificados-con-aviso-pendiente.sql.js';

// SQL crudo (regla 11, razón en el spec 55): función SECURITY DEFINER que lee fe de todos los tenants sin depender
// de app.tenant_id. El ORM no llama funciones que devuelven filas.
const EMISORES_CON_RESUMEN_PENDIENTE = 'SELECT tenant_id, emisor_id, empresa_id FROM fe.emisores_con_resumen_pendiente()';

interface FilaEmisorPendiente {
  tenant_id: string;
  emisor_id: string;
  empresa_id: string;
}

/** Fuera de toda transacción: cada emisor se procesa después con el contexto de su tenant. */
export class EmisoresConResumenPendienteSql implements EmisoresConResumenPendiente {
  constructor(private readonly dataSource: EjecutorSql) {}

  async listar(): Promise<EmisorConResumenPendiente[]> {
    const filas = (await this.dataSource.query(EMISORES_CON_RESUMEN_PENDIENTE, [])) as FilaEmisorPendiente[];
    return filas.map((fila) => ({ tenantId: fila.tenant_id, emisorId: fila.emisor_id, empresaId: fila.empresa_id }));
  }
}
