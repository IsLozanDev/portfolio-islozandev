import type { FiltroIncidentes, ListadoIncidentes } from '../ports/repositorio-incidentes.port.js';
import type { DependenciasIncidentes } from './dependencias-incidentes.js';

export type DependenciasConsultaIncidentes = Pick<DependenciasIncidentes, 'unidadDeTrabajo' | 'verificador' | 'repositorio'>;

/** Lista paginada del tenant operador, del más reciente al más antiguo. */
export class ListarIncidentes {
  constructor(private readonly dependencias: DependenciasConsultaIncidentes) {}

  async ejecutar(filtro: FiltroIncidentes): Promise<ListadoIncidentes> {
    const { unidadDeTrabajo, verificador, repositorio } = this.dependencias;
    await verificador.exigir();
    return unidadDeTrabajo.run(() => repositorio.listar(filtro));
  }
}
