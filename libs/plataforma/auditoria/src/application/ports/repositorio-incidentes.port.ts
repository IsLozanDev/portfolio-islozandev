import type { EstadoIncidente } from '../../domain/incidente/estados-incidente.js';
import type { Incidente } from '../../domain/incidente/incidente.js';

export interface FiltroIncidentes {
  estado?: EstadoIncidente;
  pagina: number;
  tamano: number;
}

export interface ListadoIncidentes {
  items: Incidente[];
  total: number;
}

/** Incidentes del tenant del contexto (el operador). Exige `UnitOfWork.run` activo. */
export interface RepositorioIncidentes {
  porId(id: string): Promise<Incidente | null>;
  porEventoOrigen(eventoOrigenId: string): Promise<Incidente | null>;
  listar(filtro: FiltroIncidentes): Promise<ListadoIncidentes>;
  /** Inserta el incidente, sus tenants afectados y sus alertas. */
  agregar(incidente: Incidente): Promise<void>;
  /** Bloqueo optimista: si otro lo cambió desde `versionLeida`, lanza ConflictoVersionIncidenteError. */
  actualizar(incidente: Incidente, versionLeida: number): Promise<void>;
}

/** Correlativo de INC-AAAA-NNNN por tenant y año, bloqueado hasta el fin de la transacción. */
export interface ContadorIncidentes {
  siguiente(anio: number): Promise<number>;
}

/** Un incidente ABIERTO que cruzó un umbral sin su alerta. Solo ids, entre todos los tenants. */
export interface UmbralPendiente {
  tenantId: string;
  incidenteId: string;
  umbralHoras: number;
}

export interface UmbralesPendientes {
  listar(ahora: Date, limite: number): Promise<UmbralPendiente[]>;
}
