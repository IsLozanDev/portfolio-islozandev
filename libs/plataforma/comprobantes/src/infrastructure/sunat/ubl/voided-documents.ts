import type { DocumentoBaja } from '../../../application/ports/pse-ose.port.js';
import { agregarCabecera, NAMESPACES_ENVIO_ASINCRONO } from './cabecera-envio-asincrono.js';
import { ConstructorXml } from './constructor-xml.js';

export const NAMESPACE_VOIDED_DOCUMENTS = 'urn:sunat:names:specification:ubl:peru:schema:xsd:VoidedDocuments-1';
const RAIZ = 'VoidedDocuments';
/** Versión de la estructura de la comunicación de baja (manual del programador de SUNAT). */
export const VERSION_ESTRUCTURA_BAJA = '1.0';

/** `VoidedDocuments` UBL 2.0 sin firmar: el primer `ext:ExtensionContent` queda vacío para la firma. */
export function generarVoidedDocuments(baja: DocumentoBaja): string {
  const xml = new ConstructorXml(NAMESPACE_VOIDED_DOCUMENTS, RAIZ, NAMESPACES_ENVIO_ASINCRONO);
  agregarCabecera(xml, xml.raiz, { ...baja, versionEstructura: VERSION_ESTRUCTURA_BAJA });
  for (const { numeroLinea, tipo, serie, numero, motivo } of baja.lineas) {
    const fila = xml.agregar(xml.raiz, 'sac:VoidedDocumentsLine');
    xml.agregar(fila, 'cbc:LineID', String(numeroLinea));
    xml.agregar(fila, 'cbc:DocumentTypeCode', tipo);
    xml.agregar(fila, 'sac:DocumentSerialID', serie);
    xml.agregar(fila, 'sac:DocumentNumberID', String(numero));
    xml.agregar(fila, 'sac:VoidReasonDescription', motivo);
  }
  return xml.serializar();
}
