import { firstValueFrom, type Observable } from 'rxjs';
import { aErrorArco } from '../models/error-arco';

/** Primera respuesta de la petición; si falla, un `ErrorArco` con el código y el mensaje de la API. */
export async function solicitar<T>(peticion: Observable<T>): Promise<T> {
  try {
    return await firstValueFrom(peticion);
  } catch (error) {
    throw aErrorArco(error);
  }
}
