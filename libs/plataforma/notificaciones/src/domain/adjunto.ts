import { AdjuntosDemasiadoGrandesError, DemasiadosAdjuntosError } from './errores.js';

/** Suma de los bytes de los adjuntos de un mensaje. El PDF A4 de FE (`CPE_PDF`) ya tiene su propio tope de 5 MB. */
export const MAXIMO_BYTES_ADJUNTOS = 10 * 1024 * 1024;
export const MAXIMO_ADJUNTOS = 5;
const PRIMER_ORDEN = 1;

/** Referencia a un archivo de TR-ARC: los bytes se leen al enviar, no viajan en la cola ni se copian en ntf. */
export interface AdjuntoMensaje {
  orden: number;
  archivoId: string;
  nombre: string;
  mime: string;
}

export type AdjuntoSolicitado = Omit<AdjuntoMensaje, 'orden'>;

/** Numera los adjuntos desde 1 en el orden recibido. DemasiadosAdjuntosError si pasan de MAXIMO_ADJUNTOS. */
export function numerarAdjuntos(solicitados: readonly AdjuntoSolicitado[]): AdjuntoMensaje[] {
  if (solicitados.length > MAXIMO_ADJUNTOS) throw new DemasiadosAdjuntosError(MAXIMO_ADJUNTOS);
  return solicitados.map((adjunto, indice) => ({ ...adjunto, orden: indice + PRIMER_ORDEN }));
}

/** AdjuntosDemasiadoGrandesError si los bytes leídos pasan de MAXIMO_BYTES_ADJUNTOS: es definitivo. */
export function exigirTamanoAdjuntos(contenidos: readonly Uint8Array[]): void {
  const total = contenidos.reduce((suma, contenido) => suma + contenido.byteLength, 0);
  if (total > MAXIMO_BYTES_ADJUNTOS) throw new AdjuntosDemasiadoGrandesError(MAXIMO_BYTES_ADJUNTOS);
}
