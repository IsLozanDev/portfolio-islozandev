import type { DatosEditables, Incidente } from '../../domain/incidente/incidente.js';
import { ACCIONES_INCIDENTE } from './auditoria-incidente.js';
import { cambiarIncidente } from './cambiar-incidente.js';
import type { DependenciasIncidentes } from './dependencias-incidentes.js';

/** Medidas, categorías de datos y titulares estimados, mientras el incidente no esté descartado ni cerrado. */
export class RegistrarMedidas {
  constructor(private readonly dependencias: DependenciasIncidentes) {}

  ejecutar(id: string, datos: DatosEditables): Promise<Incidente> {
    return cambiarIncidente(this.dependencias, id, ACCIONES_INCIDENTE.medidas, (incidente, ahora) => incidente.registrarMedidas(datos, ahora));
  }
}
