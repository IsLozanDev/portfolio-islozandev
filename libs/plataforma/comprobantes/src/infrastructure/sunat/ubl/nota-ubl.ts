import type { Element } from '@xmldom/xmldom';
import { formatearNumero } from '../../../domain/comprobante/tipo-comprobante.js';
import type { DocumentoElectronico, ReferenciaDocumento } from '../../../domain/documento-electronico.js';
import {
  ATRIBUTOS_MONEDA,
  ATRIBUTOS_VERSION_ESTRUCTURA,
  CODIGO_LEYENDA_MONTO_EN_LETRAS,
  NAMESPACES_INVOICE,
  VERSION_ESTRUCTURA,
  VERSION_UBL,
} from './atributos-ubl.js';
import { BloquesUbl, type NombresLinea } from './bloques-ubl.js';
import { ConstructorXml } from './constructor-xml.js';

/** Lo que distingue el `CreditNote` del `DebitNote`: la raíz, el total y la línea. */
export interface EstructuraNota {
  namespace: string;
  raiz: string;
  totales: string;
  linea: NombresLinea;
}

/** Una nota sin referencia es un error de programación: `documentoDesdeComprobante` la pone en toda nota. */
function exigirReferencia(documento: DocumentoElectronico): ReferenciaDocumento {
  if (!documento.referencia) throw new Error(`La nota ${formatearNumero(documento.serie, documento.numero)} no trae el comprobante que modifica`);
  return documento.referencia;
}

/**
 * Nota UBL 2.1 sin firmar, en el orden de la «Guía de elaboración de documentos electrónicos XML - UBL 2.1» de SUNAT:
 * cabecera, `DiscrepancyResponse` (comprobante, tipo de nota y motivo), `BillingReference` (serie-número y tipo del
 * origen), firma, emisor, adquirente, tributos, totales y líneas.
 */
export function generarNotaUbl(documento: DocumentoElectronico, estructura: EstructuraNota): string {
  const referencia = exigirReferencia(documento);
  const xml = new ConstructorXml(estructura.namespace, estructura.raiz, NAMESPACES_INVOICE);
  const bloques = new BloquesUbl(xml, documento);
  const raiz = xml.raiz;
  bloques.agregarExtensiones(raiz);
  agregarCabecera(xml, raiz, documento);
  agregarReferencia(xml, raiz, referencia);
  bloques.agregarReferenciaFirma(raiz);
  bloques.agregarEmisor(raiz);
  bloques.agregarAdquirente(raiz);
  bloques.agregarTotalTributos(raiz);
  bloques.agregarTotales(raiz, estructura.totales);
  bloques.agregarLineas(raiz, estructura.linea);
  return xml.serializar();
}

function agregarCabecera(xml: ConstructorXml, raiz: Element, documento: DocumentoElectronico): void {
  const { serie, numero, fechaEmision, horaEmision, montoEnLetras, moneda } = documento;
  xml.agregar(raiz, 'cbc:UBLVersionID', VERSION_UBL);
  xml.agregar(raiz, 'cbc:CustomizationID', VERSION_ESTRUCTURA, ATRIBUTOS_VERSION_ESTRUCTURA);
  xml.agregar(raiz, 'cbc:ID', formatearNumero(serie, numero));
  xml.agregar(raiz, 'cbc:IssueDate', fechaEmision);
  xml.agregar(raiz, 'cbc:IssueTime', horaEmision);
  xml.agregar(raiz, 'cbc:Note', montoEnLetras, { languageLocaleID: CODIGO_LEYENDA_MONTO_EN_LETRAS });
  xml.agregar(raiz, 'cbc:DocumentCurrencyCode', moneda, ATRIBUTOS_MONEDA);
}

function agregarReferencia(xml: ConstructorXml, raiz: Element, referencia: ReferenciaDocumento): void {
  const discrepancia = xml.agregar(raiz, 'cac:DiscrepancyResponse');
  xml.agregar(discrepancia, 'cbc:ReferenceID', referencia.serieNumero);
  xml.agregar(discrepancia, 'cbc:ResponseCode', referencia.tipoNota);
  xml.agregar(discrepancia, 'cbc:Description', referencia.motivo);
  const documentoModificado = xml.agregar(xml.agregar(raiz, 'cac:BillingReference'), 'cac:InvoiceDocumentReference');
  xml.agregar(documentoModificado, 'cbc:ID', referencia.serieNumero);
  xml.agregar(documentoModificado, 'cbc:DocumentTypeCode', referencia.tipo);
}
