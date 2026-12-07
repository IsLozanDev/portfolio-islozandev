import type { Incidente } from '../../domain/incidente/incidente.js';
import { ACCIONES_INCIDENTE } from './auditoria-incidente.js';
import { cambiarIncidente } from './cambiar-incidente.js';
import type { DependenciasIncidentes } from './dependencias-incidentes.js';

/** BORRADOR → DESCARTADO con motivo: la ruptura no afectó datos personales. */
export class DescartarIncidente {
  constructor(private readonly dependencias: DependenciasIncidentes) {}

  ejecutar(id: string, motivo: string): Promise<Incidente> {
    return cambiarIncidente(this.dependencias, id, ACCIONES_INCIDENTE.descartar, (incidente, ahora) => incidente.descartar(motivo, ahora));
  }
}
