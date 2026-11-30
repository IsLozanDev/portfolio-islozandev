import type { ComprobanteSinCdr, ComprobantesSinCdr } from '../../application/ports/comprobantes-sin-cdr.js';
import type { EjecutorSql } from './certificados-con-aviso-pendiente.sql.js';

// SQL crudo (regla 11, razón en el spec 56b): función SECURITY DEFINER que lee fe.comprobante de todos los tenants
// sin depender de app.tenant_id. El ORM no llama funciones que devuelven filas.
const COMPROBANTES_SIN_CDR = 'SELECT comprobante_id, tenant_id FROM fe.comprobantes_sin_cdr($1::timestamptz, $2::integer)';

interface FilaSinCdr {
  comprobante_id: string;
  tenant_id: string;
}

/** Fuera de toda transacción: cada recuperación abre después la suya, con el contexto de su tenant. */
export class ComprobantesSinCdrSql implements ComprobantesSinCdr {
  constructor(private readonly dataSource: EjecutorSql) {}

  async pendientes(antes: Date, limite: number): Promise<ComprobanteSinCdr[]> {
    const filas = (await this.dataSource.query(COMPROBANTES_SIN_CDR, [antes, limite])) as FilaSinCdr[];
    return filas.map((fila) => ({ comprobanteId: fila.comprobante_id, tenantId: fila.tenant_id }));
  }
}
