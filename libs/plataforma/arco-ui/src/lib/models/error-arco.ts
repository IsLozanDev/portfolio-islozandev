import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { MENSAJE_ERROR_DESCONOCIDO } from './mensajes-arco';

export const CODIGO_DESCONOCIDO = 'DESCONOCIDO';

/** Campos de los formularios a los que apunta un 422 de la API. */
export type CampoArco = 'recibidaEn' | 'correo' | 'documento' | 'fundamento' | 'justificacion';

/** Códigos 422 de los specs 64 y 65 que se muestran en un campo; el resto va arriba del formulario. */
const CAMPO_POR_CODIGO: Readonly<Record<string, CampoArco>> = {
  RECEPCION_FUTURA: 'recibidaEn',
  CORREO_TITULAR_REQUERIDO: 'correo',
  DOCUMENTO_IDENTIDAD_INVALIDO: 'documento',
  FUNDAMENTO_INVALIDO: 'fundamento',
  JUSTIFICACION_PRORROGA_INVALIDA: 'justificacion',
};

/** 409 que dicen que la solicitud ya no está como se veía: se avisa «La solicitud cambió» y se recarga. */
const CODIGOS_SOLICITUD_CAMBIADA: readonly string[] = ['CONFLICTO_VERSION', 'TRANSICION_ARCO_INVALIDA'];

/** Error de /v1/aud/arco como `{ codigo, mensaje }`: la API ya trae el mensaje en español. */
export class ErrorArco extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
    readonly estado: number | null,
    options?: { cause?: unknown },
  ) {
    super(mensaje, options);
    this.name = 'ErrorArco';
  }

  get esConflicto(): boolean {
    return this.estado === HttpStatusCode.Conflict;
  }

  get esSolicitudCambiada(): boolean {
    return this.esConflicto && CODIGOS_SOLICITUD_CAMBIADA.includes(this.codigo);
  }

  get esProhibido(): boolean {
    return this.estado === HttpStatusCode.Forbidden;
  }

  /** El campo del formulario que marca un 422, o null si el error es del formulario entero. */
  get campo(): CampoArco | null {
    if (this.estado !== HttpStatusCode.UnprocessableEntity) return null;
    return CAMPO_POR_CODIGO[this.codigo] ?? null;
  }
}

interface CuerpoDeError {
  codigo?: unknown;
  mensaje?: unknown;
}

export function aErrorArco(error: unknown): ErrorArco {
  if (error instanceof ErrorArco) return error;
  if (!(error instanceof HttpErrorResponse)) return new ErrorArco(CODIGO_DESCONOCIDO, MENSAJE_ERROR_DESCONOCIDO, null, { cause: error });
  const cuerpo = (error.error ?? {}) as CuerpoDeError;
  const codigo = typeof cuerpo.codigo === 'string' ? cuerpo.codigo : CODIGO_DESCONOCIDO;
  const mensaje = typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje : MENSAJE_ERROR_DESCONOCIDO;
  return new ErrorArco(codigo, mensaje, error.status, { cause: error });
}
