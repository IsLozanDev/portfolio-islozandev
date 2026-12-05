import type { DefinicionReporte } from '../../domain/definicion-reporte.js';

/** Lo guardado de una definición que el registro compara con el manifiesto. */
export interface DefinicionGuardada {
  codigo: string;
  huella: string;
  activo: boolean;
}

export interface CambiosDefiniciones {
  crear: DefinicionReporte[];
  /** Cambiadas o que vuelven a aparecer (se reactivan). */
  actualizar: DefinicionReporte[];
  /** Códigos retirados del manifiesto: quedan activo = false, no se borran. */
  desactivar: string[];
}

export interface SesionDefinicionesReporte {
  deProducto(productoCodigo: string): Promise<DefinicionGuardada[]>;
  aplicar(cambios: CambiosDefiniciones, versionManifiesto: string): Promise<void>;
}

/** Escritura desde el CLI del manifiesto: rep.definicion es global y la escribe la conexión dueña de las tablas. */
export interface RepositorioDefinicionesReporte {
  transaccion<T>(trabajo: (sesion: SesionDefinicionesReporte) => Promise<T>): Promise<T>;
}

/** Lectura desde la API, dentro de la UnitOfWork del caso de uso. Solo las activas. */
export interface LecturaDefinicionesReporte {
  activas(): Promise<DefinicionReporte[]>;
  activa(codigo: string): Promise<DefinicionReporte | null>;
}
