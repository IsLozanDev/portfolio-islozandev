import type { Comprobante } from '../comprobante/comprobante.js';
import { CODIGO_SUNAT_POR_TIPO, formatearNumero } from '../comprobante/tipo-comprobante.js';

export type ExtensionAdjunto = 'pdf' | 'xml';

interface IdentidadCpe {
  ruc: string;
  /** Código SUNAT del cat. 01. */
  tipo: string;
  serie: string;
  numero: number;
}

/** `RUC-TT-SERIE-NUMERO`, sin extensión: el nombre del XML y del ZIP que se envían a SUNAT (spec 52). */
export function nombreArchivoCpe({ ruc, tipo, serie, numero }: IdentidadCpe): string {
  return `${ruc}-${tipo}-${formatearNumero(serie, numero)}`;
}

/** El nombre con que el adquirente recibe el PDF o el XML: la misma regla del 52, con extensión. */
export function nombreAdjunto(ruc: string, comprobante: Comprobante, extension: ExtensionAdjunto): string {
  const { tipo, serie, numero } = comprobante.datos;
  return `${nombreArchivoCpe({ ruc, tipo: CODIGO_SUNAT_POR_TIPO[tipo], serie, numero })}.${extension}`;
}
