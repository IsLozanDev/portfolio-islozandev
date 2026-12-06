import { catchError, firstValueFrom, throwError, type Observable } from 'rxjs';
import { aErrorCms } from '../models/error-cms';

/** La petición con sus errores convertidos a `ErrorCms`: para cancelarla con `switchMap`. */
export function conErroresCms<T>(peticion: Observable<T>): Observable<T> {
  return peticion.pipe(catchError((error: unknown) => throwError(() => aErrorCms(error))));
}

/** Primera respuesta de la petición; si falla, un `ErrorCms` con el código de la API y su texto en español. */
export function solicitar<T>(peticion: Observable<T>): Promise<T> {
  return firstValueFrom(conErroresCms(peticion));
}
