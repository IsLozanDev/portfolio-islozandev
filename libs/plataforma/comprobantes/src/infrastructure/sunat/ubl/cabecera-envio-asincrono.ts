import type { Element } from '@xmldom/xmldom';
import type { EmisorEnvioAsincrono } from '../../../application/ports/pse-ose.port.js';
import { ID_FIRMA, NAMESPACES_INVOICE } from './atributos-ubl.js';
import type { ConstructorXml } from './constructor-xml.js';

// Cabecera común de SummaryDocuments (RC) y VoidedDocuments (RA): «Guía de elaboración de Resumen diario de boletas
// de venta y notas electrónicas» de SUNAT (UBL 2.0) y anexos de la RS 114-2019 y 117-2017.

export const NAMESPACES_ENVIO_ASINCRONO = {
  ...NAMESPACES_INVOICE,
  sac: 'urn:sunat:names:specification:ubl:peru:schema:xsd:SunatAggregateComponents-1',
} as const;
/** UBL 2.0: el resumen y la baja no migraron a 2.1. */
export const VERSION_UBL_ENVIO_ASINCRONO = '2.0';
/** Cat. 06: el emisor se identifica con RUC. */
const TIPO_DOCUMENTO_RUC = '6';

export interface CabeceraEnvioAsincrono {
  versionEstructura: string;
  identificador: string;
  fechaEmision: string;
  fechaGeneracion: string;
  emisor: EmisorEnvioAsincrono;
}

/** Extensión vacía para la firma, versiones, identificador, fechas, referencia a la firma y emisor, en ese orden. */
export function agregarCabecera(xml: ConstructorXml, raiz: Element, cabecera: CabeceraEnvioAsincrono): void {
  const { versionEstructura, identificador, fechaEmision, fechaGeneracion, emisor } = cabecera;
  xml.agregar(xml.agregar(xml.agregar(raiz, 'ext:UBLExtensions'), 'ext:UBLExtension'), 'ext:ExtensionContent');
  xml.agregar(raiz, 'cbc:UBLVersionID', VERSION_UBL_ENVIO_ASINCRONO);
  xml.agregar(raiz, 'cbc:CustomizationID', versionEstructura);
  xml.agregar(raiz, 'cbc:ID', identificador);
  xml.agregar(raiz, 'cbc:ReferenceDate', fechaEmision);
  xml.agregar(raiz, 'cbc:IssueDate', fechaGeneracion);
  agregarReferenciaFirma(xml, raiz, emisor);
  const proveedor = xml.agregar(raiz, 'cac:AccountingSupplierParty');
  xml.agregar(proveedor, 'cbc:CustomerAssignedAccountID', emisor.ruc);
  xml.agregar(proveedor, 'cbc:AdditionalAccountID', TIPO_DOCUMENTO_RUC);
  xml.agregar(xml.agregar(xml.agregar(proveedor, 'cac:Party'), 'cac:PartyLegalEntity'), 'cbc:RegistrationName', emisor.razonSocial);
}

function agregarReferenciaFirma(xml: ConstructorXml, raiz: Element, { ruc, razonSocial }: EmisorEnvioAsincrono): void {
  const firma = xml.agregar(raiz, 'cac:Signature');
  xml.agregar(firma, 'cbc:ID', ID_FIRMA);
  const firmante = xml.agregar(firma, 'cac:SignatoryParty');
  xml.agregar(xml.agregar(firmante, 'cac:PartyIdentification'), 'cbc:ID', ruc);
  xml.agregar(xml.agregar(firmante, 'cac:PartyName'), 'cbc:Name', razonSocial);
  const adjunto = xml.agregar(firma, 'cac:DigitalSignatureAttachment');
  xml.agregar(xml.agregar(adjunto, 'cac:ExternalReference'), 'cbc:URI', `#${ID_FIRMA}`);
}
