import type { Incidente } from '../../domain/incidente/incidente.js';
import { ACCIONES_INCIDENTE } from './auditoria-incidente.js';
import { cambiarIncidente } from './cambiar-incidente.js';
import type { DependenciasIncidentes } from './dependencias-incidentes.js';

/** NOTIFICADO o NOTIFICADO_FUERA_DE_PLAZO → CERRADO. */
export class CerrarIncidente {
  constructor(private readonly dependencias: DependenciasIncidentes) {}

  ejecutar(id: string): Promise<Incidente> {
    return cambiarIncidente(this.dependencias, id, ACCIONES_INCIDENTE.cerrar, (incidente, ahora) => incidente.cerrar(ahora));
  }
}
