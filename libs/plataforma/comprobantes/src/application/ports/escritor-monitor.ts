import type { ComprobanteMonitor } from './lectura-monitor.js';

/**
 * Archivo de la exportación del monitor, escrito al vuelo sobre la respuesta (spec 57, patrón del 20b). `abrir` es el
 * primer byte: se llama solo después de dejar auditada la exportación.
 */
export interface EscritorMonitor {
  abrir(): void;
  escribir(comprobantes: readonly ComprobanteMonitor[]): Promise<void>;
  terminar(): Promise<void>;
}

export type FabricaEscritorMonitor = (destino: NodeJS.WritableStream) => EscritorMonitor;

export const FABRICA_ESCRITOR_MONITOR = Symbol('FABRICA_ESCRITOR_MONITOR');
