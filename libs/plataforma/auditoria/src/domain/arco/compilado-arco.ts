import type { AporteArco, DatosAporte, EstadoAporte } from './aporte-arco.js';
import type { DecisionArco } from './decision-arco.js';
import type { DerechoArco } from './derechos-arco.js';

/** Categoría ARC del compilado, sensible: su descarga queda auditada (db/02s_aud_arco_atencion.sql). */
export const CATEGORIA_COMPILADO_ARCO = 'COMPILADO_ARCO';
export const MIME_COMPILADO_ARCO = 'application/json';
/** El tope de adjuntos de TR-NOT (10 MB sumados): aud no importa not (PL-10). Un compilado mayor no se adjunta. */
export const BYTES_MAXIMOS_COMPILADO_ADJUNTO = 10 * 1024 * 1024;
const EXTENSION_COMPILADO = '.json';
const SANGRIA_JSON = 2;

export interface SeccionCompiladoArco {
  aportante: string;
  estado: EstadoAporte;
  /** Solo si el aportante entregó datos. */
  datos: DatosAporte | null;
}

/** El documento que recibe el titular de un ACCESO. Claves en snake_case, como la API. */
export interface CompiladoArco {
  numero: string;
  derecho: DerechoArco;
  /** ISO 8601 UTC. */
  generado_en: string;
  decision: DecisionArco;
  secciones: SeccionCompiladoArco[];
}

export interface CabeceraCompiladoArco {
  numero: string;
  derecho: DerechoArco;
  decision: DecisionArco;
}

/** Una sección por aportante, en orden de código; los datos solo de los que quedaron APORTADO. */
export function armarCompiladoArco(cabecera: CabeceraCompiladoArco, aportes: readonly AporteArco[], ahora: Date): CompiladoArco {
  return {
    numero: cabecera.numero,
    derecho: cabecera.derecho,
    generado_en: ahora.toISOString(),
    decision: cabecera.decision,
    secciones: [...aportes]
      .sort((uno, otro) => uno.aportante.localeCompare(otro.aportante))
      .map((aporte) => ({ aportante: aporte.aportante, estado: aporte.estado, datos: aporte.estado === 'APORTADO' ? aporte.datos : null })),
  };
}

/** `ARCO-AAAA-NNNNN.json`. */
export function nombreCompiladoArco(numero: string): string {
  return `${numero}${EXTENSION_COMPILADO}`;
}

export function serializarCompiladoArco(compilado: CompiladoArco): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(compilado, null, SANGRIA_JSON));
}

export function cabeComoAdjunto(bytes: number): boolean {
  return bytes <= BYTES_MAXIMOS_COMPILADO_ADJUNTO;
}
