import type { DocumentoElectronico, TipoDocumentoElectronico, TotalesDocumento } from '../documento-electronico.js';
import { formatearNumero, type Moneda } from '../comprobante/tipo-comprobante.js';

/** Los mismos que el CHECK de fe.resumen_item.accion. MODIFICAR queda en el modelo y no se genera (spec 55). */
export const ACCIONES_RESUMEN = ['ADICIONAR', 'MODIFICAR', 'ANULAR'] as const;
export type AccionResumen = (typeof ACCIONES_RESUMEN)[number];

/** Cat. 19 de SUNAT: estado del ítem en el resumen. */
export const CODIGO_ESTADO_POR_ACCION: Readonly<Record<AccionResumen, string>> = { ADICIONAR: '1', MODIFICAR: '2', ANULAR: '3' };

export interface ItemResumen {
  comprobanteId: string;
  accion: AccionResumen;
}

/** Un comprobante que espera resumen: la fecha de emisión decide en qué resumen entra. */
export interface CandidatoResumen extends ItemResumen {
  fechaEmision: string;
}

/** Lo que lleva cada línea de SummaryDocuments: sin nombre ni dirección del adquirente. */
export interface LineaResumen {
  numeroLinea: number;
  /** Cat. 01: 03, 07 u 08. */
  tipo: TipoDocumentoElectronico;
  /** «B001-00000102». */
  serieNumero: string;
  /** Cat. 06 y número; «0» y «0» para «Clientes varios». */
  adquirente: { tipoDocumento: string; numero: string };
  /** Solo en una nota: la boleta que modifica. */
  referencia: { tipo: TipoDocumentoElectronico; serieNumero: string } | null;
  accion: AccionResumen;
  moneda: Moneda;
  /** «0.18»: SUNAT rechaza el resumen sin la tasa del IGV en la línea (2992). */
  tasaIgv: string;
  totales: TotalesDocumento;
}

export function lineaResumenDe(documento: DocumentoElectronico, accion: AccionResumen, numeroLinea: number): LineaResumen {
  const { tipo, serie, numero, adquirente, referencia, moneda, tasaIgv, totales } = documento;
  return {
    numeroLinea,
    tipo,
    serieNumero: formatearNumero(serie, numero),
    adquirente: { tipoDocumento: adquirente.tipoDocumento, numero: adquirente.numero },
    referencia: referencia ? { tipo: referencia.tipo, serieNumero: referencia.serieNumero } : null,
    accion,
    moneda,
    tasaIgv,
    totales,
  };
}
