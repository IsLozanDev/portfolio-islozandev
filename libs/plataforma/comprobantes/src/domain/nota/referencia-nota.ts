import { DatosComprobanteInvalidosError } from '../errores.js';
import type { TipoComprobante } from '../comprobante/tipo-comprobante.js';

/** El largo de fe.comprobante.motivo_nota y su CHECK (TR-RNF-021: motivo obligatorio). */
export const LARGO_MINIMO_MOTIVO = 5;
export const LARGO_MAXIMO_MOTIVO = 250;

/** El comprobante que la nota modifica, el tipo de nota (cat. 09 o 10) y el motivo. */
export interface ReferenciaNota {
  comprobanteOrigenId: string;
  tipoOrigen: TipoComprobante;
  serieOrigen: string;
  numeroOrigen: number;
  tipoNota: string;
  motivo: string;
}

/** Sin espacios a los lados; DatosComprobanteInvalidosError (400) si no tiene de 5 a 250 caracteres. */
export function exigirMotivo(motivo: string): string {
  const recortado = motivo.trim();
  if (recortado.length >= LARGO_MINIMO_MOTIVO && recortado.length <= LARGO_MAXIMO_MOTIVO) return recortado;
  throw new DatosComprobanteInvalidosError(`motivo: debe tener de ${LARGO_MINIMO_MOTIVO} a ${LARGO_MAXIMO_MOTIVO} caracteres`);
}
