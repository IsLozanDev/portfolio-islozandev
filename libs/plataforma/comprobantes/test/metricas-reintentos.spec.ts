import { metrics } from '@opentelemetry/api';
import { AggregationTemporality, InMemoryMetricExporter, MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { GAUGES_REINTENTOS, registrarMetricasReintentos } from '../src/infrastructure/metricas-reintentos.js';
import type { ConteoReintentos } from '../src/infrastructure/typeorm/reintentos-entre-tenants.sql.js';

const UNA_HORA_MS = 3_600_000;

describe('registrarMetricasReintentos (spec 56)', () => {
  let lector: PeriodicExportingMetricReader;
  let leerConteo: () => Promise<ConteoReintentos>;
  const avisos: unknown[] = [];

  const valores = async () => {
    const { resourceMetrics } = await lector.collect();
    return Object.fromEntries(
      resourceMetrics.scopeMetrics.flatMap((alcance) => alcance.metrics.map((metrica) => [metrica.descriptor.name, metrica.dataPoints[0]?.value])),
    );
  };

  beforeAll(() => {
    lector = new PeriodicExportingMetricReader({ exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE), exportIntervalMillis: UNA_HORA_MS });
    metrics.setGlobalMeterProvider(new MeterProvider({ readers: [lector] }));
    registrarMetricasReintentos({ conteo: () => leerConteo() }, (error) => void avisos.push(error));
  });

  afterAll(async () => {
    await lector.shutdown();
    metrics.disable();
  });

  it('publica fe.reintentos.pendientes y fe.reintentos.vencidos', async () => {
    leerConteo = async () => ({ pendientes: 140, vencidos: 2 });
    expect(await valores()).toEqual({ [GAUGES_REINTENTOS.pendientes]: 140, [GAUGES_REINTENTOS.vencidos]: 2 });
  });

  it('si la base falla, avisa y no rompe la exportación', async () => {
    const falla = new Error('base caída');
    leerConteo = async () => {
      throw falla;
    };
    await expect(lector.collect()).resolves.toBeDefined();
    expect(avisos).toEqual([falla]);
  });
});
