import { metrics } from '@opentelemetry/api';
import type { EstadoCircuito } from '../domain/envio/circuito.js';
import type { AmbienteEmisor } from '../domain/estado-emisor.js';

const MEDIDOR = 'vitrina-fe';
export const GAUGE_ESTADO_CIRCUITO = 'fe.circuito.estado';

/** Valor del gauge por estado: 0 cerrado, 1 semiabierto, 2 abierto. */
export const VALOR_ESTADO_CIRCUITO: Record<EstadoCircuito, number> = { CERRADO: 0, SEMIABIERTO: 1, ABIERTO: 2 };

interface EstadoObservado {
  proveedor: string;
  ambiente: AmbienteEmisor;
  estado: EstadoCircuito;
}

/** El último estado que este worker vio de cada circuito; el gauge lo lee en cada exportación. */
export class EstadosCircuito {
  private readonly observados = new Map<string, EstadoObservado>();

  anotar(proveedor: string, ambiente: AmbienteEmisor, estado: EstadoCircuito): void {
    this.observados.set(`${proveedor}:${ambiente}`, { proveedor, ambiente, estado });
  }

  todos(): EstadoObservado[] {
    return [...this.observados.values()];
  }
}

/** Como registrarMetricasReintentos (spec 56): sin SDK registrado el medidor es no-op. */
export function registrarMetricasCircuito(estados: EstadosCircuito): void {
  const gauge = metrics.getMeter(MEDIDOR).createObservableGauge(GAUGE_ESTADO_CIRCUITO, {
    description: 'Estado del circuito de envío por proveedor y ambiente: 0 cerrado, 1 semiabierto, 2 abierto',
  });
  gauge.addCallback((resultado) => {
    for (const { proveedor, ambiente, estado } of estados.todos()) resultado.observe(VALOR_ESTADO_CIRCUITO[estado], { proveedor, ambiente });
  });
}
