import type { DefinicionReporte } from '../domain/definicion-reporte.js';
import type { DependenciasReportes } from './dependencias-reportes.js';

/** TR-CA-235: los reportes activos cuyo permiso tiene el actor, en el orden del código. */
export class ListarReportes {
  constructor(private readonly dependencias: Pick<DependenciasReportes, 'unidadDeTrabajo' | 'lectura' | 'permisos'>) {}

  ejecutar(): Promise<DefinicionReporte[]> {
    const { unidadDeTrabajo, lectura, permisos } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const activas = await lectura.activas();
      const permitidas = await Promise.all(activas.map((definicion) => permisos.tiene(definicion.permiso)));
      return activas.filter((_definicion, indice) => permitidas[indice]);
    });
  }
}
