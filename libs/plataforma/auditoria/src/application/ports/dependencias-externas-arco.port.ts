import type { DocumentoArco } from '../../domain/arco/documento-identidad.js';
import type { ParametroPlazoArco } from '../../domain/arco/plazo-arco.js';

// Lo que el registro ARCO necesita de arc, per, cfg y cat. aud no los importa (PL-10): los adaptadores los arma apps/api.

export const DOCUMENTO_IDENTIDAD_ARCO = Symbol('DocumentoIdentidadArco');

/** Sobre ARCHIVO_PORT: el archivo del tenant del contexto, o null si no existe en él. */
export interface DocumentoIdentidadArco {
  describir(archivoId: string): Promise<DocumentoArco | null>;
}

export const TITULAR_PERSONA = Symbol('TitularPersona');

/** Sobre PERSONA_PORT: el id de la persona del tenant con ese documento, o null. */
export interface TitularPersona {
  personaId(tipoDocumento: string, numeroDocumento: string): Promise<string | null>;
}

export const PLAZOS_ARCO = Symbol('PlazosArco');

/** Sobre PARAMETRO_PORT: los días hábiles vigentes del parámetro en el tenant. */
export interface PlazosArco {
  diasHabiles(parametro: ParametroPlazoArco): Promise<number>;
}

export const CALENDARIO_ARCO = Symbol('CalendarioArco');

/**
 * Sobre CALENDARIO_PORT, sin sucursal: feriados globales y del tenant, y el sábado según
 * `plat.calendario.sabado_habil` del tenant. Fechas `YYYY-MM-DD`.
 */
export interface CalendarioArco {
  /** No cuenta `fecha`. */
  sumarDiasHabiles(fecha: string, dias: number): Promise<string>;
  esDiaHabil(fecha: string): Promise<boolean>;
}
