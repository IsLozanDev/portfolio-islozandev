import { DOMParser } from '@xmldom/xmldom';
import { SignedXml } from 'xml-crypto';
import * as xpath from 'xpath';
import type { DocumentoBaja, DocumentoResumen } from '../src/application/ports/pse-ose.port.js';
import { documentoDesdeComprobante } from '../src/domain/comprobante/documento-desde-comprobante.js';
import { lineaResumenDe } from '../src/domain/resumen/item-resumen.js';
import { llaveDesdePfx } from '../src/infrastructure/sunat/firma/llave-desde-pfx.js';
import { generarBajaFirmada, generarResumenFirmado } from '../src/infrastructure/sunat/generar-xml-firmado.js';
import { generarSummaryDocuments } from '../src/infrastructure/sunat/ubl/summary-documents.js';
import { generarVoidedDocuments } from '../src/infrastructure/sunat/ubl/voided-documents.js';
import { CLAVE_PFX, crearPfx } from './support/certificados.js';
import { comprobante, EMPRESA, ESTABLECIMIENTO, nota, respondido } from './support/comprobante-de-prueba.js';

const AHORA = new Date('2026-11-25T15:00:00Z');
const NAMESPACES = {
  rc: 'urn:sunat:names:specification:ubl:peru:schema:xsd:SummaryDocuments-1',
  ra: 'urn:sunat:names:specification:ubl:peru:schema:xsd:VoidedDocuments-1',
  sac: 'urn:sunat:names:specification:ubl:peru:schema:xsd:SunatAggregateComponents-1',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  ext: 'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2',
  ds: 'http://www.w3.org/2000/09/xmldsig#',
};
const seleccionar = xpath.useNamespaces(NAMESPACES);
const EMISOR = { ruc: EMPRESA.ruc, razonSocial: EMPRESA.razonSocial };

function consultas(xml: string) {
  const documento = new DOMParser().parseFromString(xml, 'text/xml') as unknown as Node;
  const nodos = (expresion: string) => seleccionar(expresion, documento) as Node[];
  return {
    valores: (expresion: string) => nodos(expresion).map((nodo) => nodo.textContent ?? ''),
    hijos: (expresion: string) => nodos(expresion).flatMap((nodo) => Array.from(nodo.childNodes).filter((hijo) => hijo.nodeType === 1).map((hijo) => hijo.nodeName)),
  };
}

function verifica(xmlFirmado: string, certificadoPem: string): boolean {
  const documento = new DOMParser().parseFromString(xmlFirmado, 'text/xml');
  const [firma] = Array.from(documento.getElementsByTagNameNS(NAMESPACES.ds, 'Signature'));
  const verificador = new SignedXml({ publicCert: certificadoPem });
  verificador.loadSignature(firma as unknown as Node);
  return verificador.checkSignature(xmlFirmado);
}

const boleta = respondido(comprobante({ tipo: 'BOLETA', serie: 'B001', modoEnvio: 'RESUMEN', adquirente: null }, 7));
const documentoBoleta = documentoDesdeComprobante(boleta, EMPRESA, ESTABLECIMIENTO, '0');
const documentoNota = documentoDesdeComprobante(nota({ serie: 'B001' }, boleta), EMPRESA, ESTABLECIMIENTO, '0');

const resumen: DocumentoResumen = {
  identificador: 'RC-20261125-1',
  fechaEmision: '2026-11-24',
  fechaGeneracion: '2026-11-25',
  emisor: EMISOR,
  lineas: [lineaResumenDe(documentoBoleta, 'ADICIONAR', 1), lineaResumenDe(documentoNota, 'ADICIONAR', 2), lineaResumenDe(documentoBoleta, 'ANULAR', 3)],
  porFirmar: [],
};

const baja: DocumentoBaja = {
  identificador: 'RA-20261125-1',
  fechaEmision: '2026-11-24',
  fechaGeneracion: '2026-11-25',
  emisor: EMISOR,
  lineas: [{ numeroLinea: 1, tipo: '01', serie: 'F001', numero: 102, motivo: 'RUC del adquirente errado & otro' }],
};

describe('SummaryDocuments y VoidedDocuments (spec 55, guía de resumen diario de SUNAT)', () => {
  it('SummaryDocuments: cabecera UBL 2.0, versión 1.1, ReferenceDate de los comprobantes e IssueDate de la generación', () => {
    const consulta = consultas(generarSummaryDocuments(resumen));
    expect(consulta.hijos('/rc:SummaryDocuments')).toEqual([
      'ext:UBLExtensions',
      'cbc:UBLVersionID',
      'cbc:CustomizationID',
      'cbc:ID',
      'cbc:ReferenceDate',
      'cbc:IssueDate',
      'cac:Signature',
      'cac:AccountingSupplierParty',
      'sac:SummaryDocumentsLine',
      'sac:SummaryDocumentsLine',
      'sac:SummaryDocumentsLine',
    ]);
    expect(consulta.valores('/rc:SummaryDocuments/cbc:UBLVersionID | /rc:SummaryDocuments/cbc:CustomizationID')).toEqual(['2.0', '1.1']);
    expect(consulta.valores('/rc:SummaryDocuments/cbc:ID | /rc:SummaryDocuments/cbc:ReferenceDate | /rc:SummaryDocuments/cbc:IssueDate')).toEqual([
      'RC-20261125-1',
      '2026-11-24',
      '2026-11-25',
    ]);
    expect(consulta.valores('/rc:SummaryDocuments/cac:AccountingSupplierParty/cbc:*')).toEqual([EMPRESA.ruc, '6']);
    expect(consulta.valores('/rc:SummaryDocuments/cac:AccountingSupplierParty/cac:Party/cac:PartyLegalEntity/cbc:RegistrationName')).toEqual([
      EMPRESA.razonSocial,
    ]);
  });

  it('cada línea: tipo, serie-número, adquirente, estado del cat. 19, total, valores de venta e IGV; la nota con su referencia', () => {
    const consulta = consultas(generarSummaryDocuments(resumen));
    const linea = '/rc:SummaryDocuments/sac:SummaryDocumentsLine';
    expect(consulta.hijos(`${linea}[1]`)).toEqual([
      'cbc:LineID',
      'cbc:DocumentTypeCode',
      'cbc:ID',
      'cac:AccountingCustomerParty',
      'cac:Status',
      'sac:TotalAmount',
      'sac:BillingPayment',
      'sac:BillingPayment',
      'sac:BillingPayment',
      'cac:TaxTotal',
    ]);
    expect(consulta.valores(`${linea}/cbc:DocumentTypeCode`)).toEqual(['03', '07', '03']);
    expect(consulta.valores(`${linea}/cbc:ID`)).toEqual(['B001-00000007', 'B001-00000001', 'B001-00000007']);
    expect(consulta.valores(`${linea}/cac:Status/cbc:ConditionCode`)).toEqual(['1', '1', '3']);
    expect(consulta.valores(`${linea}[2]/cac:BillingReference/cac:InvoiceDocumentReference/cbc:*`)).toEqual(['B001-00000007', '03']);
    expect(consulta.valores(`${linea}[1]/sac:TotalAmount`)).toEqual([documentoBoleta.totales.total]);
    expect(consulta.valores(`${linea}[1]/sac:BillingPayment/cbc:InstructionID`)).toEqual(['01', '02', '03']);
    expect(consulta.valores(`${linea}[1]/sac:BillingPayment/cbc:PaidAmount`)).toEqual([
      documentoBoleta.totales.gravado,
      documentoBoleta.totales.exonerado,
      documentoBoleta.totales.inafecto,
    ]);
    expect(consulta.valores(`${linea}[1]/cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:*`)).toEqual(['1000', 'IGV', 'VAT']);
    // La beta de SUNAT rechaza el resumen sin la tasa del tributo (2992).
    expect(consulta.valores(`${linea}[1]/cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cbc:Percent`)).toEqual(['18.00']);
  });

  it('VoidedDocuments: versión 1.0, serie, número sin ceros y motivo por línea', () => {
    const consulta = consultas(generarVoidedDocuments(baja));
    expect(consulta.valores('/ra:VoidedDocuments/cbc:UBLVersionID | /ra:VoidedDocuments/cbc:CustomizationID')).toEqual(['2.0', '1.0']);
    expect(consulta.valores('/ra:VoidedDocuments/cbc:ID')).toEqual(['RA-20261125-1']);
    expect(consulta.hijos('/ra:VoidedDocuments/sac:VoidedDocumentsLine')).toEqual([
      'cbc:LineID',
      'cbc:DocumentTypeCode',
      'sac:DocumentSerialID',
      'sac:DocumentNumberID',
      'sac:VoidReasonDescription',
    ]);
    expect(consulta.valores('/ra:VoidedDocuments/sac:VoidedDocumentsLine/*')).toEqual(['1', '01', 'F001', '102', 'RUC del adquirente errado & otro']);
  });

  it('el RC y el RA se firman con el certificado del emisor y el nombre de archivo es RUC-RC-… y RUC-RA-…', () => {
    const pfx = crearPfx(AHORA);
    const { certificadoPem } = llaveDesdePfx(pfx, CLAVE_PFX);
    const firmadoResumen = generarResumenFirmado(resumen, { pfx, clave: CLAVE_PFX });
    const firmadaBaja = generarBajaFirmada(baja, { pfx, clave: CLAVE_PFX });
    expect([firmadoResumen.nombreArchivo, firmadaBaja.nombreArchivo]).toEqual([`${EMPRESA.ruc}-RC-20261125-1`, `${EMPRESA.ruc}-RA-20261125-1`]);
    const xmlResumen = new TextDecoder().decode(firmadoResumen.xml);
    expect(verifica(xmlResumen, certificadoPem)).toBe(true);
    expect(verifica(new TextDecoder().decode(firmadaBaja.xml), certificadoPem)).toBe(true);
    expect(consultas(xmlResumen).valores('/rc:SummaryDocuments/ext:UBLExtensions/ext:UBLExtension/ext:ExtensionContent/ds:Signature/@Id')).toEqual([
      'SignatureSP',
    ]);
    expect(firmadoResumen.hash).not.toBe('');
  });
});
