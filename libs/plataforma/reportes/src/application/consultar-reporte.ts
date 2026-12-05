import type { DefinicionReporte } from '../domain/definicion-reporte.js';
import { reporteVisible, type DependenciasReportes } from './dependencias-reportes.js';

/** Nombre, filtros, columnas, alcance, formatos y datos personales de un reporte visible para el actor. */
export class ConsultarReporte {
  constructor(private readonly dependencias: Pick<DependenciasReportes, 'unidadDeTrabajo' | 'lectura' | 'permisos'>) {}

  ejecutar(codigo: string): Promise<DefinicionReporte> {
    return this.dependencias.unidadDeTrabajo.run(() => reporteVisible(this.dependencias, codigo));
  }
}
