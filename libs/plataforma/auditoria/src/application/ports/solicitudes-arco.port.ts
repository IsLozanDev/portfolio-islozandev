import type { DerechoArco, EstadoArco } from '../../domain/arco/derechos-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';

export interface FiltroSolicitudesArco {
  estado?: EstadoArco;
  derecho?: DerechoArco;
  /** true: solo abiertas con el plazo pasado; false: todas menos esas. */
  vencidas?: boolean;
  pagina: number;
  tamano: number;
}

export interface ListadoSolicitudesArco {
  items: SolicitudArco[];
  total: number;
}

/** Solicitudes ARCO del tenant del contexto. Exige `UnitOfWork.run` activo. */
export interface RepositorioSolicitudesArco {
  porId(id: string): Promise<SolicitudArco | null>;
  /** `hoy` (`YYYY-MM-DD` en Perú) decide cuáles están vencidas. */
  listar(filtro: FiltroSolicitudesArco, hoy: string): Promise<ListadoSolicitudesArco>;
  /** Si el id ya existe (otro registro a la vez, u otro tenant), lanza SolicitudArcoDistintaError. */
  agregar(solicitud: SolicitudArco): Promise<void>;
  /** Bloqueo optimista: si otro la cambió desde `versionLeida`, lanza ConflictoVersionArcoError. Inserta las alertas nuevas. */
  actualizar(solicitud: SolicitudArco, versionLeida: number): Promise<void>;
}

/** Correlativo de ARCO-AAAA-NNNNN por tenant y año, bloqueado hasta el fin de la transacción. */
export interface ContadorArco {
  siguiente(anio: number): Promise<number>;
}

/** Un umbral de una solicitud abierta cuya fecha llegó sin su alerta. Solo ids, entre todos los tenants. */
export interface UmbralArcoPendiente {
  tenantId: string;
  solicitudId: string;
  umbral: number;
}

export interface UmbralesArcoPendientes {
  listar(hoy: string, limite: number): Promise<UmbralArcoPendiente[]>;
}
