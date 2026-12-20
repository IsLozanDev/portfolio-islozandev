import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH, OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { map } from 'rxjs';
import type { LugarEncontrado, RespuestaBusquedaUbicacion } from '../models/ubicacion';
import { solicitar } from '../utils/solicitar';
import { RUTA_CMS } from './sitios.cliente';

/**
 * «Ubicar en el mapa» (84h). POST para que la dirección no quede en la URL. Los errores salen como `ErrorCms` y no abren
 * el modal del shell: el campo los muestra como aviso bajo el botón.
 */
@Injectable({ providedIn: 'root' })
export class UbicacionesCliente {
  private readonly http = inject(HttpClient);
  private readonly urlBusquedas = `${inject(CONFIG_AUTH).apiUrl}${RUTA_CMS}/ubicaciones/busquedas`;

  /** Hasta 5 lugares; una lista vacía si no hubo coincidencias. */
  buscar(direccion: string): Promise<LugarEncontrado[]> {
    const context = new HttpContext().set(OMITIR_AVISO_ERROR, true);
    return solicitar(this.http.post<RespuestaBusquedaUbicacion>(this.urlBusquedas, { direccion }, { context }).pipe(map(({ resultados }) => resultados)));
  }
}
