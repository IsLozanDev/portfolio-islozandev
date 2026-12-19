export const ALMACEN_COMPILADO_ARCO = Symbol('AlmacenCompiladoArco');

export interface CompiladoPorGuardar {
  solicitudId: string;
  /** `ARCO-AAAA-NNNNN.json`. */
  nombre: string;
  contenido: Uint8Array;
}

/**
 * Sobre ARCHIVO_SISTEMA_PORT, con categoría COMPILADO_ARCO y la solicitud como entidad dueña: aud no importa arc (PL-10).
 * El archivo nace DISPONIBLE y se une a la transacción del llamador. Lo arma apps/api.
 */
export interface AlmacenCompiladoArco {
  /** Devuelve el id del archivo en ARC. */
  guardar(compilado: CompiladoPorGuardar): Promise<string>;
}
