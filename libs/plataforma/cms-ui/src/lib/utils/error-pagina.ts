import { CODIGOS_ERROR_CMS } from '../models/mensajes-sitio';
import { MENSAJE_CONFLICTO_PAGINA } from '../models/mensajes-pagina';
import type { ErrorCms } from '../models/error-cms';

/** Como `ErrorCms.message`, pero el conflicto de versión habla de la página y no del sitio. */
export function mensajeErrorPagina(error: ErrorCms): string {
  return esConflictoDeVersion(error) ? MENSAJE_CONFLICTO_PAGINA : error.message;
}

export function esConflictoDeVersion(error: ErrorCms): boolean {
  return error.codigo === CODIGOS_ERROR_CMS.conflictoVersion;
}
