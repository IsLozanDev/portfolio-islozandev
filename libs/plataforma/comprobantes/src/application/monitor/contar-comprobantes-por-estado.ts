import { ESTADOS_COMPROBANTE, type EstadoComprobante } from '../../domain/comprobante/tipo-comprobante.js';
import { validarFiltroMonitor, type FiltroMonitor } from '../../domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import type { CantidadPorEstado } from '../ports/lectura-monitor.js';
import { resolverFiltro, type DependenciasMonitor } from './alcance-monitor.js';

export type TotalesPorEstado = Record<EstadoComprobante, number>;

/** Los seis estados, en el orden de ESTADOS_COMPROBANTE; los que no tienen comprobantes, en cero. */
function totalesCompletos(cantidades: readonly CantidadPorEstado[]): TotalesPorEstado {
  const porEstado = new Map(cantidades.map(({ estado, cantidad }) => [estado, cantidad]));
  return Object.fromEntries(ESTADOS_COMPROBANTE.map((estado) => [estado, porEstado.get(estado) ?? 0])) as TotalesPorEstado;
}

/** Totales por estado con los mismos filtros que la lista, sin el de estado (TR-RF-063). */
export class ContarComprobantesPorEstado {
  constructor(private readonly dependencias: DependenciasMonitor) {}

  async ejecutar(filtro: FiltroMonitor): Promise<TotalesPorEstado> {
    const sinEstado: FiltroMonitor = { ...validarFiltroMonitor(filtro), estado: undefined };
    return this.dependencias.unidadDeTrabajo.run(async () => {
      const resuelto = await resolverFiltro(this.dependencias, sinEstado, PERMISOS_FE.monitorear);
      return totalesCompletos(await this.dependencias.lectura.contarPorEstado(resuelto));
    });
  }
}
