import { DOMParser } from '@xmldom/xmldom';
import { SignedXml } from 'xml-crypto';
import { documentoDesdeComprobante } from '../src/domain/comprobante/documento-desde-comprobante.js';
import type { DocumentoElectronico } from '../src/domain/documento-electronico.js';
import { llaveDesdePfx } from '../src/infrastructure/sunat/firma/llave-desde-pfx.js';
import { generarXmlFirmado } from '../src/infrastructure/sunat/generar-xml-firmado.js';
import { generarCreditNoteUbl } from '../src/infrastructure/sunat/ubl/credit-note-ubl.js';
import { generarDebitNoteUbl } from '../src/infrastructure/sunat/ubl/debit-note-ubl.js';
import { CLAVE_PFX, crearPfx } from './support/certificados.js';
import { comprobante, EMPRESA, ESTABLECIMIENTO, linea, nota, respondido } from './support/comprobante-de-prueba.js';
import { consultasUbl } from './support/xpath-ubl.js';

const NC = 'cn:CreditNote';
const ND = 'dn:DebitNote';
const NAMESPACE_DS = 'http://www.w3.org/2000/09/xmldsig#';
const AHORA = new Date('2026-11-24T15:00:00Z');

const documentoDe = (cambios: Parameters<typeof nota>[0] = {}): DocumentoElectronico =>
  documentoDesdeComprobante(nota(cambios, respondido(comprobante())), EMPRESA, ESTABLECIMIENTO, '6');
const creditoTotal = () => documentoDe();
const debitoIntereses = () => documentoDe({ tipo: 'NOTA_DEBITO', serie: 'FD01', motivo: 'Intereses por mora', lineas: [linea('1', '25')] });

/** Los hijos directos de la raíz, en orden: la guía de SUNAT fija la secuencia del XSD. */
function hijosDeLaRaiz(xml: string): string[] {
  const raiz = new DOMParser().parseFromString(xml, 'text/xml').documentElement;
  return Array.from(raiz?.childNodes ?? [])
    .filter((nodo) => nodo.nodeType === 1)
    .map((nodo) => nodo.nodeName);
}

describe('CreditNote y DebitNote UBL 2.1 (spec 54)', () => {
  it('el documento de una nota lleva el comprobante que modifica, el tipo de nota y el motivo', () => {
    expect(creditoTotal()).toMatchObject({
      tipo: '07',
      serie: 'F001',
      numero: 1,
      referencia: { tipo: '01', serieNumero: 'F001-00000100', tipoNota: '01', motivo: 'Anulación de la operación' },
    });
    expect(documentoDesdeComprobante(comprobante(), EMPRESA, ESTABLECIMIENTO, '6').referencia).toBeUndefined();
  });

  it('CreditNote: cabecera, DiscrepancyResponse y BillingReference en el orden de la guía, sin InvoiceTypeCode', () => {
    const xml = generarCreditNoteUbl(creditoTotal());
    expect(hijosDeLaRaiz(xml)).toEqual([
      'ext:UBLExtensions',
      'cbc:UBLVersionID',
      'cbc:CustomizationID',
      'cbc:ID',
      'cbc:IssueDate',
      'cbc:IssueTime',
      'cbc:Note',
      'cbc:DocumentCurrencyCode',
      'cac:DiscrepancyResponse',
      'cac:BillingReference',
      'cac:Signature',
      'cac:AccountingSupplierParty',
      'cac:AccountingCustomerParty',
      'cac:TaxTotal',
      'cac:LegalMonetaryTotal',
      'cac:CreditNoteLine',
      'cac:CreditNoteLine',
    ]);
    const consulta = consultasUbl(xml);
    expect(consulta.valor(`${NC}/cbc:ID`)).toBe('F001-00000001');
    expect(consulta.valor(`${NC}/cac:DiscrepancyResponse/cbc:ReferenceID`)).toBe('F001-00000100');
    expect(consulta.valor(`${NC}/cac:DiscrepancyResponse/cbc:ResponseCode`)).toBe('01');
    expect(consulta.valor(`${NC}/cac:DiscrepancyResponse/cbc:Description`)).toBe('Anulación de la operación');
    expect(consulta.valor(`${NC}/cac:BillingReference/cac:InvoiceDocumentReference/cbc:ID`)).toBe('F001-00000100');
    expect(consulta.valor(`${NC}/cac:BillingReference/cac:InvoiceDocumentReference/cbc:DocumentTypeCode`)).toBe('01');
    expect(consulta.valor(`${NC}/cac:LegalMonetaryTotal/cbc:PayableAmount`)).toBe('118.00');
    expect(consulta.valor(`${NC}/cac:TaxTotal/cbc:TaxAmount`)).toBe('18.00');
    expect(consulta.valores(`${NC}/cac:CreditNoteLine/cbc:CreditedQuantity`)).toEqual(['1.0000', '4.0000']);
    expect(consulta.valor(`${NC}/cac:CreditNoteLine/cbc:CreditedQuantity/@unitCode`)).toBe('NIU');
    expect(consulta.cuenta(`${NC}/cac:PaymentTerms`)).toBe(0);
  });

  it('DebitNote: RequestedMonetaryTotal y DebitNoteLine/DebitedQuantity, con el IGV de la línea', () => {
    const xml = generarDebitNoteUbl(debitoIntereses());
    const hijos = hijosDeLaRaiz(xml);
    expect(hijos.slice(-3)).toEqual(['cac:TaxTotal', 'cac:RequestedMonetaryTotal', 'cac:DebitNoteLine']);
    expect(hijos).not.toContain('cac:LegalMonetaryTotal');
    const consulta = consultasUbl(xml);
    expect(consulta.valor(`${ND}/cbc:ID`)).toBe('FD01-00000001');
    expect(consulta.valor(`${ND}/cac:DiscrepancyResponse/cbc:ResponseCode`)).toBe('01');
    expect(consulta.valor(`${ND}/cac:RequestedMonetaryTotal/cbc:PayableAmount`)).toBe('29.50');
    expect(consulta.valor(`${ND}/cac:DebitNoteLine/cbc:DebitedQuantity`)).toBe('1.0000');
    expect(consulta.valor(`${ND}/cac:DebitNoteLine/cac:TaxTotal/cbc:TaxAmount`)).toBe('4.50');
  });

  it('SP-16: la nota lleva la leyenda de su comprobante después de la 1000', () => {
    const origen = respondido(comprobante({ lineas: [linea('1', '50', 'EXONERADO')], leyendas: ['2002'] }));
    const consulta = consultasUbl(generarCreditNoteUbl(documentoDesdeComprobante(nota({}, origen), EMPRESA, ESTABLECIMIENTO, '6')));
    expect(consulta.valores('/*/cbc:Note/@languageLocaleID')).toEqual(['1000', '2002']);
  });

  it('una nota sin referencia es un error de programación', () => {
    const sinReferencia = creditoTotal();
    delete sinReferencia.referencia;
    expect(() => generarCreditNoteUbl(sinReferencia)).toThrow('no trae el comprobante que modifica');
  });

  it('generarXmlFirmado elige CreditNote o DebitNote por tipo, firma con el certificado del emisor y nombra RUC-07/08-SERIE-NUMERO', () => {
    const pfx = crearPfx(AHORA);
    const { certificadoPem } = llaveDesdePfx(pfx, CLAVE_PFX);
    for (const [documento, raiz, nombre] of [
      [creditoTotal(), 'CreditNote', '20601234561-07-F001-00000001'],
      [debitoIntereses(), 'DebitNote', '20601234561-08-FD01-00000001'],
    ] as const) {
      const firmado = generarXmlFirmado(documento, { pfx, clave: CLAVE_PFX });
      const xml = new TextDecoder().decode(firmado.xml);
      const documentoFirmado = new DOMParser().parseFromString(xml, 'text/xml');
      expect([documentoFirmado.documentElement?.localName, firmado.nombreArchivo]).toEqual([raiz, nombre]);
      const [firma] = Array.from(documentoFirmado.getElementsByTagNameNS(NAMESPACE_DS, 'Signature'));
      const verificador = new SignedXml({ publicCert: certificadoPem });
      verificador.loadSignature(firma as unknown as Node);
      expect(verificador.checkSignature(xml)).toBe(true);
      expect(firmado.hash).toMatch(/^[A-Za-z0-9+/=]+$/);
    }
  });
});
