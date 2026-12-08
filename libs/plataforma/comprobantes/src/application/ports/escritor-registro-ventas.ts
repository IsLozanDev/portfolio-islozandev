import type { FormatoRegistro } from '../../domain/registro-ventas/estados-registro.js';
import type { GeneradorRegistro } from '../../domain/registro-ventas/estructura-rvie.js';
import type { FilaRegistroVentas } from '../../domain/registro-ventas/fila-registro-ventas.js';
import type { Periodo } from '../../domain/registro-ventas/periodo.js';
import type { ResumenRegistro } from '../../domain/registro-ventas/resumen-registro.js';

/** Lo que el archivo necesita antes de su primer byte. */
export interface CabeceraRegistro {
  generador: GeneradorRegistro;
  periodo: Periodo;
  /** El de la norma en TXT; `registro-ventas-{ruc}-{periodo}.xlsx` en XLSX. */
  nombreArchivo: string;
}

/**
 * Archivo del registro de ventas escrito al vuelo sobre la respuesta (spec 119, patrón del 57). `abrir` es el primer
 * byte: se llama solo después de dejar auditada la exportación. `terminar` cierra el destino.
 */
export interface EscritorRegistroVentas {
  abrir(cabecera: CabeceraRegistro): void;
  escribir(filas: readonly FilaRegistroVentas[]): Promise<void>;
  terminar(resumen: ResumenRegistro): Promise<void>;
}

export type FabricaEscritorRegistro = (formato: FormatoRegistro, destino: NodeJS.WritableStream) => EscritorRegistroVentas;

export const FABRICA_ESCRITOR_REGISTRO = Symbol('FABRICA_ESCRITOR_REGISTRO');
