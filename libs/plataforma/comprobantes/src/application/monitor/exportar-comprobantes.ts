import { AuditoriaNoDisponibleError, ExportacionDemasiadoGrandeError, type AuditoriaPort } from '@vitrina/plataforma/auditoria';
import { MAXIMO_FILAS_EXPORTACION, validarFiltroMonitor, type FiltroMonitor } from '../../domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import { ENTIDAD_COMPROBANTE } from '../emitir-comprobante-auditado.js';
import type { EscritorMonitor } from '../ports/escritor-monitor.js';
import { resolverFiltro, type DependenciasMonitor } from './alcance-monitor.js';

export const EVENTO_AUDITORIA_EXPORTACION_ERROR = 'fe.monitor.exportacion.auditoria_error';
const ENTIDAD_EXPORTADA = { entidadTipo: ENTIDAD_COMPROBANTE, entidadId: 'exportacion' } as const;

export interface DependenciasExportacionMonitor extends DependenciasMonitor {
  auditoria: Pick<AuditoriaPort, 'registrar'>;
  /** Log estructurado: solo el nombre del error, nunca los filtros ni las filas (TR-RNF-026). */
  avisar: (mensaje: string, datos: Record<string, unknown>) => void;
}

/**
 * Exportación XLSX al vuelo del monitor con el alcance del actor (spec 57, patrón del 20b). La fila plat.fe.exportar
 * queda escrita en su propia transacción antes del primer byte: si no se puede escribir, no se exporta (TR-RNF-013).
 */
export class ExportarComprobantes {
  constructor(private readonly dependencias: DependenciasExportacionMonitor) {}

  async ejecutar(filtro: FiltroMonitor, escritor: EscritorMonitor): Promise<void> {
    const filtroValido = validarFiltroMonitor(filtro);
    const { unidadDeTrabajo, lectura } = this.dependencias;

    const { resuelto, filas } = await unidadDeTrabajo.run(async () => {
      const filtroResuelto = await resolverFiltro(this.dependencias, filtroValido, PERMISOS_FE.exportar);
      return { resuelto: filtroResuelto, filas: await lectura.contar(filtroResuelto) };
    });
    if (filas > MAXIMO_FILAS_EXPORTACION) throw new ExportacionDemasiadoGrandeError(filas, MAXIMO_FILAS_EXPORTACION);
    await this.auditar(filtroValido, filas);

    escritor.abrir();
    await unidadDeTrabajo.run(() => lectura.recorrer(resuelto, (comprobantes) => escritor.escribir(comprobantes)));
    await escritor.terminar();
  }

  private async auditar(filtro: FiltroMonitor, filas: number): Promise<void> {
    const { unidadDeTrabajo, auditoria, avisar } = this.dependencias;
    const filtros = Object.fromEntries(Object.entries(filtro).filter(([, valor]) => valor !== undefined));
    try {
      await unidadDeTrabajo.run(() => auditoria.registrar({ accion: PERMISOS_FE.exportar, ...ENTIDAD_EXPORTADA, despues: { filtros, filas } }));
    } catch (error) {
      avisar(EVENTO_AUDITORIA_EXPORTACION_ERROR, { error: error instanceof Error ? error.name : typeof error });
      throw new AuditoriaNoDisponibleError();
    }
  }
}
