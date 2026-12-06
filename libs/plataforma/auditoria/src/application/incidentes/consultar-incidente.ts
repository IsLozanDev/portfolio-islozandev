import type { Incidente } from '../../domain/incidente/incidente.js';
import { incidenteExistente } from './dependencias-incidentes.js';
import type { DependenciasConsultaIncidentes } from './listar-incidentes.js';

/** Detalle con tenants afectados y alertas emitidas. */
export class ConsultarIncidente {
  constructor(private readonly dependencias: DependenciasConsultaIncidentes) {}

  async ejecutar(id: string): Promise<Incidente> {
    const { unidadDeTrabajo, verificador, repositorio } = this.dependencias;
    await verificador.exigir();
    return unidadDeTrabajo.run(() => incidenteExistente(repositorio, id));
  }
}
