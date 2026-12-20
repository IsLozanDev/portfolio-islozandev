/** Un lugar que devolvió `POST /v1/cms/ubicaciones/busquedas` (84h), con 6 decimales. */
export interface LugarEncontrado {
  nombre: string;
  latitud: number;
  longitud: number;
}

export interface RespuestaBusquedaUbicacion {
  resultados: LugarEncontrado[];
}
