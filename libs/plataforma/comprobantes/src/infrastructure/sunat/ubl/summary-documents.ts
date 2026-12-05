import type { Element } from '@xmldom/xmldom';
import type { DocumentoResumen } from '../../../application/ports/pse-ose.port.js';
import { CODIGO_ESTADO_POR_ACCION, type LineaResumen } from '../../../domain/resumen/item-resumen.js';
import { atributosMoneda } from './atributos-ubl.js';
import { porcentajeIgv } from './bloques-ubl.js';
import { agregarCabecera, NAMESPACES_ENVIO_ASINCRONO } from './cabecera-envio-asincrono.js';
import { ConstructorXml } from './constructor-xml.js';

export const NAMESPACE_SUMMARY_DOCUMENTS = 'urn:sunat:names:specification:ubl:peru:schema:xsd:SummaryDocuments-1';
const RAIZ = 'SummaryDocuments';
/** Versión de la estructura del resumen desde la RS 114-2019 (con el estado por ítem). */
export const VERSION_ESTRUCTURA_RESUMEN = '1.1';
/** `sac:BillingPayment/cbc:InstructionID`: gravadas, exoneradas e inafectas, obligatorias en la guía aun en 0.00. */
const TIPO_IMPORTE = { gravado: '01', exonerado: '02', inafecto: '03' } as const;
/** Cat. 05: IGV. */
const TRIBUTO_IGV = { id: '1000', nombre: 'IGV', codigoInternacional: 'VAT' } as const;

/** `SummaryDocuments` UBL 2.0 sin firmar: el primer `ext:ExtensionContent` queda vacío para la firma. */
export function generarSummaryDocuments(resumen: DocumentoResumen): string {
  const xml = new ConstructorXml(NAMESPACE_SUMMARY_DOCUMENTS, RAIZ, NAMESPACES_ENVIO_ASINCRONO);
  agregarCabecera(xml, xml.raiz, { ...resumen, versionEstructura: VERSION_ESTRUCTURA_RESUMEN });
  for (const linea of resumen.lineas) agregarLinea(xml, xml.raiz, linea);
  return xml.serializar();
}

function agregarLinea(xml: ConstructorXml, raiz: Element, linea: LineaResumen): void {
  const { numeroLinea, tipo, serieNumero, adquirente, referencia, accion, moneda, totales } = linea;
  const atributosDeMoneda = atributosMoneda(moneda);
  const fila = xml.agregar(raiz, 'sac:SummaryDocumentsLine');
  xml.agregar(fila, 'cbc:LineID', String(numeroLinea));
  xml.agregar(fila, 'cbc:DocumentTypeCode', tipo);
  xml.agregar(fila, 'cbc:ID', serieNumero);
  const cliente = xml.agregar(fila, 'cac:AccountingCustomerParty');
  xml.agregar(cliente, 'cbc:CustomerAssignedAccountID', adquirente.numero);
  xml.agregar(cliente, 'cbc:AdditionalAccountID', adquirente.tipoDocumento);
  if (referencia) {
    const documento = xml.agregar(xml.agregar(fila, 'cac:BillingReference'), 'cac:InvoiceDocumentReference');
    xml.agregar(documento, 'cbc:ID', referencia.serieNumero);
    xml.agregar(documento, 'cbc:DocumentTypeCode', referencia.tipo);
  }
  xml.agregar(xml.agregar(fila, 'cac:Status'), 'cbc:ConditionCode', CODIGO_ESTADO_POR_ACCION[accion]);
  xml.agregar(fila, 'sac:TotalAmount', totales.total, atributosDeMoneda);
  for (const [importe, codigo] of [
    [totales.gravado, TIPO_IMPORTE.gravado],
    [totales.exonerado, TIPO_IMPORTE.exonerado],
    [totales.inafecto, TIPO_IMPORTE.inafecto],
  ] as const) {
    const pago = xml.agregar(fila, 'sac:BillingPayment');
    xml.agregar(pago, 'cbc:PaidAmount', importe, atributosDeMoneda);
    xml.agregar(pago, 'cbc:InstructionID', codigo);
  }
  const tributos = xml.agregar(fila, 'cac:TaxTotal');
  xml.agregar(tributos, 'cbc:TaxAmount', totales.igv, atributosDeMoneda);
  const subtotal = xml.agregar(tributos, 'cac:TaxSubtotal');
  xml.agregar(subtotal, 'cbc:TaxAmount', totales.igv, atributosDeMoneda);
  const categoria = xml.agregar(subtotal, 'cac:TaxCategory');
  xml.agregar(categoria, 'cbc:Percent', porcentajeIgv(linea.tasaIgv));
  const esquema = xml.agregar(categoria, 'cac:TaxScheme');
  xml.agregar(esquema, 'cbc:ID', TRIBUTO_IGV.id);
  xml.agregar(esquema, 'cbc:Name', TRIBUTO_IGV.nombre);
  xml.agregar(esquema, 'cbc:TaxTypeCode', TRIBUTO_IGV.codigoInternacional);
}
