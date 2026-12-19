import type { AporteArco, ResultadoAporte } from '../../domain/arco/aporte-arco.js';

export const APORTANTES_ARCO = Symbol('AportantesArco');

/** De quién se piden los datos. Sin persona enlazada el aportante responde SIN_DATOS. */
export interface TitularAporte {
  /** La persona de PER enlazada al registrar la solicitud, o null. */
  personaTitularId: string | null;
}

/**
 * Un componente o producto que guarda datos del titular (spec 65). Se registran varios bajo `APORTANTES_ARCO`; los de
 * productos se suman con este mismo contrato. Corre en la transacción de la recolección y debe leer con límite.
 */
export interface AportanteArco {
  /** Código en mayúsculas, único entre los aportantes: `PER`, `AUD`. */
  readonly codigo: string;
  /** Un fallo se lanza: la recolección deja el aporte en ERROR y sigue con los demás. */
  aportar(titular: TitularAporte): Promise<ResultadoAporte>;
}

/** aud.aporte_arco del tenant del contexto. Exige `UnitOfWork.run` activo. */
export interface RepositorioAportesArco {
  /** Por código de aportante. */
  deSolicitud(solicitudId: string): Promise<AporteArco[]>;
  /** Inserta o reemplaza el aporte de ese aportante. */
  guardar(aporte: AporteArco): Promise<void>;
}

/**
 * Corre el trabajo en un punto de retorno de la transacción activa: si falla, se revierte solo lo suyo y la transacción
 * sigue utilizable. Sin él, un error de base de un aportante abortaría toda la recolección.
 */
export interface PuntoDeRetorno {
  intentar<T>(trabajo: () => Promise<T>): Promise<T>;
}
