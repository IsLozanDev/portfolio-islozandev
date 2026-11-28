import { metrics } from '@opentelemetry/api';
import type { ConteoReintentos } from './typeorm/reintentos-entre-tenants.sql.js';

const MEDIDOR = 'vitrina-fe';

export const GAUGES_REINTENTOS = {
  pendientes: 'fe.reintentos.pendientes',
  vencidos: 'fe.reintentos.vencidos',
} as const;

export interface LectorConteoReintentos {
  conteo(): Promise<ConteoReintentos>;
}

/**
 * Spec 56, como registrarMetricasOutbox (spec 21): el SDK los lee en cada exportación; sin SDK registrado el medidor
 * es no-op y la base no se consulta. Los lee el monitor (57) y las alertas de TR-OBS (R3).
 */
export function registrarMetricasReintentos(lector: LectorConteoReintentos, avisar: (error: unknown) => void): void {
  const medidor = metrics.getMeter(MEDIDOR);
  const pendientes = medidor.createObservableGauge(GAUGES_REINTENTOS.pendientes, { description: 'Comprobantes en el calendario de reintentos de envío' });
  const vencidos = medidor.createObservableGauge(GAUGES_REINTENTOS.vencidos, { description: 'Comprobantes pendientes con el plazo de envío vencido' });

  medidor.addBatchObservableCallback(
    async (resultado) => {
      try {
        const conteo = await lector.conteo();
        resultado.observe(pendientes, conteo.pendientes);
        resultado.observe(vencidos, conteo.vencidos);
      } catch (error) {
        // Sin observación la serie queda sin dato; una alerta por ausencia de datos lo detecta.
        avisar(error);
      }
    },
    [pendientes, vencidos],
  );
}
