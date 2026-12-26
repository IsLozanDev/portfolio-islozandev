import type { ValidationErrors } from '@angular/forms';
import { mensajeDeValidacion } from '@vitrina/shared/ui';
import { MENSAJES_VALIDACION_ARCO } from '../models/mensajes-arco';
import { ERROR_API, ERROR_CORREO_REQUERIDO, ERROR_FECHA_FUTURA } from './formulario-registro';

/** Mensaje del primer error de un campo: los propios de ARCO, el 422 de la API o los genéricos de `shared/ui`. */
export function mensajeDeCampoArco(errores: ValidationErrors | null): string | null {
  if (!errores) return null;
  if (errores[ERROR_API]) return String(errores[ERROR_API]);
  if (errores[ERROR_FECHA_FUTURA]) return MENSAJES_VALIDACION_ARCO.fechaFutura;
  if (errores[ERROR_CORREO_REQUERIDO]) return MENSAJES_VALIDACION_ARCO.correoRequerido;
  return mensajeDeValidacion(errores);
}
