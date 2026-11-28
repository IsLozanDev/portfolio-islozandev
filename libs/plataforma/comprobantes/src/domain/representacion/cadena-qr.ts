import { TIPO_DOCUMENTO_SIN_DOCUMENTO } from '../comprobante/adquirente.js';

const SEPARADOR_QR = '|';
const CAMPO_VACIO = '';

export interface DatosQr {
  ruc: string;
  /** Código SUNAT del cat. 01: `01` o `03`. */
  tipo: string;
  serie: string;
  /** Con sus 8 dígitos: `00000123`. */
  numero: string;
  igv: string;
  total: string;
  /** `AAAA-MM-DD`. */
  fechaEmision: string;
  /** Código interno de TIPO_DOC_IDENTIDAD del adquirente: `RUC`, `DNI`, `DOC_0`… */
  tipoDocumentoAdquirente: string;
  /** Código SUNAT (cat. 06) del tipo de documento; null si el catálogo no lo tiene. */
  tipoDocumentoSunatAdquirente: string | null;
  numeroDocumentoAdquirente: string;
  hash: string | null;
}

/** TR-RF-061: los 10 campos del QR en orden. Clientes varios: tipo y número vacíos; sin respuesta: hash vacío. */
export function cadenaQr(datos: DatosQr): string {
  const sinDocumento = datos.tipoDocumentoAdquirente === TIPO_DOCUMENTO_SIN_DOCUMENTO;
  return [
    datos.ruc,
    datos.tipo,
    datos.serie,
    datos.numero,
    datos.igv,
    datos.total,
    datos.fechaEmision,
    sinDocumento ? CAMPO_VACIO : (datos.tipoDocumentoSunatAdquirente ?? CAMPO_VACIO),
    sinDocumento ? CAMPO_VACIO : datos.numeroDocumentoAdquirente,
    datos.hash ?? CAMPO_VACIO,
  ].join(SEPARADOR_QR);
}
