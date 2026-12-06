import type { Confirmacion, Incidente } from '../../domain/incidente/incidente.js';
import { ACCIONES_INCIDENTE } from './auditoria-incidente.js';
import { cambiarIncidente } from './cambiar-incidente.js';
import type { DependenciasIncidentes } from './dependencias-incidentes.js';

/** BORRADOR → ABIERTO: el plazo corre desde la fecha de conocimiento. Publica aud.incidente.registrado. */
export class ConfirmarIncidente {
  constructor(private readonly dependencias: DependenciasIncidentes) {}

  ejecutar(id: string, confirmacion: Confirmacion): Promise<Incidente> {
    return cambiarIncidente(this.dependencias, id, ACCIONES_INCIDENTE.confirmar, (incidente, ahora) => incidente.confirmar(confirmacion, ahora));
  }
}
