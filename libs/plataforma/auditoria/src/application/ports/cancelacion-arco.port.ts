import type { EjecucionCancelacion, ResultadoIntentoCancelacion } from '../../domain/arco/cancelacion-arco.js';

export const EJECUTORES_CANCELACION = Symbol('EjecutoresCancelacion');

/** El titular según la solicitud. Sin persona enlazada PER responde SIN_DATOS; NOT y FE buscan también por correo y documento. */
export interface TitularCancelacion {
  personaTitularId: string | null;
  tipoDocumento: string;
  numeroDocumento: string;
  correo: string | null;
  /** El inicio de la ejecución: lo creado después (la respuesta al titular) es evidencia y no se toca. */
  hasta: Date;
}

/**
 * Un componente de plataforma que anonimiza o informa su bloqueo legal ante una cancelación ARCO (spec 68). Se
 * registran varios bajo `EJECUTORES_CANCELACION`, como `AportanteArco`. Corre en la transacción de la ejecución.
 */
export interface EjecutorCancelacion {
  /** Código en mayúsculas, único entre los ejecutores: `PER`, `NOT`, `FE`. */
  readonly codigo: string;
  /** Un fallo se lanza: se revierte solo lo suyo, queda en ERROR y la ejecución sigue con los demás. */
  ejecutar(titular: TitularCancelacion): Promise<ResultadoIntentoCancelacion>;
}

/** aud.cancelacion_arco del tenant del contexto. Exige `UnitOfWork.run` activo. */
export interface RepositorioCancelacionArco {
  /** Por código de ejecutor. */
  deSolicitud(solicitudId: string): Promise<EjecucionCancelacion[]>;
  /** Inserta o reemplaza la ejecución de ese ejecutor. */
  guardar(ejecucion: EjecucionCancelacion): Promise<void>;
}
