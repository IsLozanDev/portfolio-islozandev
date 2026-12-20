import { HttpErrorResponse } from '@angular/common/http';
import { mensajeErrorCms } from './mensajes-sitio';

export const CODIGO_DESCONOCIDO_CMS = 'DESCONOCIDO';

/** Lo que la API agrega a `BLOQUE_INVALIDO` y `PAGINA_DEMASIADO_GRANDE` (spec 84). */
export interface DetalleErrorCms {
  /** Su texto, con el límite o el motivo concreto. */
  mensajeApi: string | null;
  /** Posición del bloque inválido, desde 0. */
  indice: number | null;
  campo: string | null;
}

const SIN_DETALLE: DetalleErrorCms = { mensajeApi: null, indice: null, campo: null };

/** Error de /v1/cms con el código de la API y el texto en español de `MENSAJES_ERROR_CMS`. */
export class ErrorCms extends Error {
  constructor(
    readonly codigo: string,
    readonly estado: number | null,
    options?: { cause?: unknown },
    readonly detalle: DetalleErrorCms = SIN_DETALLE,
  ) {
    super(mensajeErrorCms(codigo), options);
    this.name = 'ErrorCms';
  }
}

interface CuerpoDeError {
  codigo?: unknown;
  mensaje?: unknown;
  indice?: unknown;
  campo?: unknown;
}

function detalleDe(error: HttpErrorResponse): DetalleErrorCms {
  const cuerpo = (error.error ?? {}) as CuerpoDeError;
  return {
    mensajeApi: typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje : null,
    indice: typeof cuerpo.indice === 'number' ? cuerpo.indice : null,
    campo: typeof cuerpo.campo === 'string' ? cuerpo.campo : null,
  };
}

function codigoDe(error: HttpErrorResponse): string {
  const cuerpo = (error.error ?? {}) as CuerpoDeError;
  return typeof cuerpo.codigo === 'string' ? cuerpo.codigo : CODIGO_DESCONOCIDO_CMS;
}

export function aErrorCms(error: unknown): ErrorCms {
  if (error instanceof ErrorCms) return error;
  if (!(error instanceof HttpErrorResponse)) return new ErrorCms(CODIGO_DESCONOCIDO_CMS, null, { cause: error });
  return new ErrorCms(codigoDe(error), error.status, { cause: error }, detalleDe(error));
}
