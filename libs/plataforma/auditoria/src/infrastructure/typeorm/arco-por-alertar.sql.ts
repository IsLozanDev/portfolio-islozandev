import type { DataSource } from 'typeorm';
import type { UmbralArcoPendiente, UmbralesArcoPendientes } from '../../application/ports/solicitudes-arco.port.js';

// SQL crudo (regla 11, razón en el spec 64): función SECURITY DEFINER que lee aud.solicitud_arco de todos los tenants
// sin depender de app.tenant_id. El ORM no llama funciones que devuelven filas.
const ARCO_POR_ALERTAR = 'SELECT tenant_id, solicitud_id, umbral FROM aud.arco_por_alertar($1::date, $2::integer)';

interface FilaUmbralArco {
  tenant_id: string;
  solicitud_id: string;
  umbral: number;
}

/** Fuera de toda transacción: cada alerta abre después la suya, con el contexto de su tenant. */
export class ArcoPorAlertarSql implements UmbralesArcoPendientes {
  constructor(private readonly dataSource: Pick<DataSource, 'query'>) {}

  async listar(hoy: string, limite: number): Promise<UmbralArcoPendiente[]> {
    const filas = (await this.dataSource.query(ARCO_POR_ALERTAR, [hoy, limite])) as FilaUmbralArco[];
    return filas.map((fila) => ({ tenantId: fila.tenant_id, solicitudId: fila.solicitud_id, umbral: Number(fila.umbral) }));
  }
}
