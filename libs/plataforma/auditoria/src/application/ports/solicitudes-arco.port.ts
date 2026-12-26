import type { ConteoMensualArco } from '../../domain/arco/cumplimiento-arco.js';
import type { DerechoArco, EstadoArco } from '../../domain/arco/derechos-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';

export interface FiltroSolicitudesArco {
  estado?: EstadoArco;
  derecho?: DerechoArco;
  /** true: solo abiertas con el plazo pasado; false: todas menos esas. */
  vencidas?: boolean;
  /** true: solo REGISTRADA, EN_ATENCION y EN_EJECUCION, de la que vence antes a la que vence después; false: las demás. */
  abiertas?: boolean;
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
  /**
   * Bloqueo optimista: si otro la cambió desde `versionLeida`, lanza ConflictoVersionArcoError. Deja las marcas de
   * alerta como las tiene la solicitud: inserta las nuevas y borra las que la prórroga olvidó.
   */
  actualizar(solicitud: SolicitudArco, versionLeida: number): Promise<void>;
  /** Solo los meses con solicitudes recibidas en `anio`. `hoy` (`YYYY-MM-DD` en Perú) decide cuáles abiertas ya vencieron. */
  cumplimientoPorMes(anio: number, hoy: string): Promise<ConteoMensualArco[]>;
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
