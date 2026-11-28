import type { ReintentoDebido } from '../../application/ports/repositorio-reintentos.js';
import type { EjecutorSql } from './certificados-con-aviso-pendiente.sql.js';

// SQL crudo (regla 11, razón en el spec 56): funciones SECURITY DEFINER que leen fe.reintento_envio de todos los
// tenants sin depender de app.tenant_id. El ORM no llama funciones que devuelven filas.
const REINTENTOS_DEBIDOS = 'SELECT comprobante_id, tenant_id, intentos FROM fe.reintentos_debidos($1::timestamptz, $2::integer)';
const REINTENTOS_POR_ALERTAR = 'SELECT comprobante_id, tenant_id, intentos FROM fe.reintentos_por_alertar($1::timestamptz, $2::integer)';

interface FilaDebida {
  comprobante_id: string;
  tenant_id: string;
  intentos: number;
}

/** Fuera de toda transacción: cada reintento o alerta abre después la suya, con el contexto de su tenant. */
export class ReintentosEntreTenantsSql {
  constructor(private readonly dataSource: EjecutorSql) {}

  debidos(ahora: Date, limite: number): Promise<ReintentoDebido[]> {
    return this.leer(REINTENTOS_DEBIDOS, ahora, limite);
  }

  porAlertar(ahora: Date, limite: number): Promise<ReintentoDebido[]> {
    return this.leer(REINTENTOS_POR_ALERTAR, ahora, limite);
  }

  private async leer(consulta: string, ahora: Date, limite: number): Promise<ReintentoDebido[]> {
    const filas = (await this.dataSource.query(consulta, [ahora, limite])) as FilaDebida[];
    return filas.map((fila) => ({ comprobanteId: fila.comprobante_id, tenantId: fila.tenant_id, intentos: Number(fila.intentos) }));
  }
}
