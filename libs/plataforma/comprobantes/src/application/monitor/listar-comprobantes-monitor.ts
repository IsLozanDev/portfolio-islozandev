import { validarFiltroMonitor, validarPaginacionMonitor, type FiltroMonitor, type PaginacionMonitor } from '../../domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import type { ComprobanteMonitor } from '../ports/lectura-monitor.js';
import { resolverFiltro, type DependenciasMonitor } from './alcance-monitor.js';

export interface ListadoMonitor {
  items: ComprobanteMonitor[];
  total: number;
}

/** Lista paginada del monitor con el alcance del actor (TR-RF-063, TR-CA-159). */
export class ListarComprobantesMonitor {
  constructor(private readonly dependencias: DependenciasMonitor) {}

  async ejecutar(filtro: FiltroMonitor, paginacion: Partial<PaginacionMonitor>): Promise<ListadoMonitor> {
    const filtroValido = validarFiltroMonitor(filtro);
    const pagina = validarPaginacionMonitor(paginacion);
    return this.dependencias.unidadDeTrabajo.run(async () => {
      const resuelto = await resolverFiltro(this.dependencias, filtroValido, PERMISOS_FE.monitorear);
      return this.dependencias.lectura.listar(resuelto, pagina);
    });
  }
}
