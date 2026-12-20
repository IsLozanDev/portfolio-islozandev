import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { MENSAJE_ERROR_DESCONOCIDO } from './mensajes-incidentes';

export const CODIGO_DESCONOCIDO = 'DESCONOCIDO';

/** Campos de los formularios a los que apunta un 422 de la API. */
export type CampoIncidente = 'fechaConocimiento' | 'tenantsAfectados' | 'notificadoEn' | 'justificacion';

/** Códigos 422 del spec 63 que se muestran en un campo; el resto va arriba del formulario. */
const CAMPO_POR_CODIGO: Readonly<Record<string, CampoIncidente>> = {
  FECHA_CONOCIMIENTO_FUTURA: 'fechaConocimiento',
  TENANT_AFECTADO_INEXISTENTE: 'tenantsAfectados',
  NOTIFICACION_ANTERIOR_AL_CONOCIMIENTO: 'notificadoEn',
  NOTIFICACION_FUTURA: 'notificadoEn',
  JUSTIFICACION_TARDIA_REQUERIDA: 'justificacion',
};

/** Error de /v1/aud/incidentes como `{ codigo, mensaje }`: la API ya trae el mensaje en español. */
export class ErrorIncidente extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
    readonly estado: number | null,
    options?: { cause?: unknown },
  ) {
    super(mensaje, options);
    this.name = 'ErrorIncidente';
  }

  get esConflicto(): boolean {
    return this.estado === HttpStatusCode.Conflict;
  }

  get esProhibido(): boolean {
    return this.estado === HttpStatusCode.Forbidden;
  }

  /** El campo del formulario que marca un 422, o null si el error es del formulario entero. */
  get campo(): CampoIncidente | null {
    if (this.estado !== HttpStatusCode.UnprocessableEntity) return null;
    return CAMPO_POR_CODIGO[this.codigo] ?? null;
  }
}

interface CuerpoDeError {
  codigo?: unknown;
  mensaje?: unknown;
}

export function aErrorIncidente(error: unknown): ErrorIncidente {
  if (error instanceof ErrorIncidente) return error;
  if (!(error instanceof HttpErrorResponse)) return new ErrorIncidente(CODIGO_DESCONOCIDO, MENSAJE_ERROR_DESCONOCIDO, null, { cause: error });
  const cuerpo = (error.error ?? {}) as CuerpoDeError;
  const codigo = typeof cuerpo.codigo === 'string' ? cuerpo.codigo : CODIGO_DESCONOCIDO;
  const mensaje = typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje : MENSAJE_ERROR_DESCONOCIDO;
  return new ErrorIncidente(codigo, mensaje, error.status, { cause: error });
}
