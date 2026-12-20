export interface LugarEncontrado {
  /** `display_name` del proveedor. */
  nombre: string;
  /** Redondeada a 6 decimales. */
  latitud: number;
  /** Redondeada a 6 decimales. */
  longitud: number;
}

/** Búsqueda de una dirección en un proveedor externo. Sin coincidencias devuelve una lista vacía, no un error. */
export interface Geocodificador {
  /** Como máximo `MAXIMO_RESULTADOS` lugares. `pais` es el código ISO 3166-1 alfa-2 en minúsculas. */
  buscar(direccion: string, pais: string): Promise<LugarEncontrado[]>;
}

export const MAXIMO_RESULTADOS = 5;
