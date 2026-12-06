import { HttpErrorResponse } from '@angular/common/http';
import { mensajeErrorCms } from './mensajes-sitio';

export const CODIGO_DESCONOCIDO_CMS = 'DESCONOCIDO';

/** Error de /v1/cms con el código de la API y el texto en español de `MENSAJES_ERROR_CMS`. */
export class ErrorCms extends Error {
  constructor(
    readonly codigo: string,
    readonly estado: number | null,
    options?: { cause?: unknown },
  ) {
    super(mensajeErrorCms(codigo), options);
    this.name = 'ErrorCms';
  }
}

interface CuerpoDeError {
  codigo?: unknown;
}

function codigoDe(error: HttpErrorResponse): string {
  const cuerpo = (error.error ?? {}) as CuerpoDeError;
  return typeof cuerpo.codigo === 'string' ? cuerpo.codigo : CODIGO_DESCONOCIDO_CMS;
}

export function aErrorCms(error: unknown): ErrorCms {
  if (error instanceof ErrorCms) return error;
  if (!(error instanceof HttpErrorResponse)) return new ErrorCms(CODIGO_DESCONOCIDO_CMS, null, { cause: error });
  return new ErrorCms(codigoDe(error), error.status, { cause: error });
}
