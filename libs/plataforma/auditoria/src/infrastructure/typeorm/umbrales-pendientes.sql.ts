import type { DataSource } from 'typeorm';
import type { UmbralesPendientes, UmbralPendiente } from '../../application/ports/repositorio-incidentes.port.js';

// SQL crudo (regla 11, razón en el spec 63): función SECURITY DEFINER que lee aud.incidente de todos los tenants sin
// depender de app.tenant_id. El ORM no llama funciones que devuelven filas.
const INCIDENTES_POR_ALERTAR = 'SELECT tenant_id, incidente_id, umbral_horas FROM aud.incidentes_por_alertar($1::timestamptz, $2::integer)';

interface FilaUmbral {
  tenant_id: string;
  incidente_id: string;
  umbral_horas: number;
}

/** Fuera de toda transacción: cada alerta abre después la suya, con el contexto de su tenant. */
export class UmbralesPendientesSql implements UmbralesPendientes {
  constructor(private readonly dataSource: Pick<DataSource, 'query'>) {}

  async listar(ahora: Date, limite: number): Promise<UmbralPendiente[]> {
    const filas = (await this.dataSource.query(INCIDENTES_POR_ALERTAR, [ahora, limite])) as FilaUmbral[];
    return filas.map((fila) => ({ tenantId: fila.tenant_id, incidenteId: fila.incidente_id, umbralHoras: Number(fila.umbral_horas) }));
  }
}
