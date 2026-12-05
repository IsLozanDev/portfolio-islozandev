import type { DocumentoBaja, DocumentoResumen } from '../../application/ports/pse-ose.port.js';
import type { DocumentoElectronico, TipoDocumentoElectronico } from '../../domain/documento-electronico.js';
import { nombreArchivoCpe } from '../../domain/entrega/nombre-adjunto.js';
import { firmarXml } from './firma/firmador-xml.js';
import { llaveDesdePfx } from './firma/llave-desde-pfx.js';
import { generarCreditNoteUbl } from './ubl/credit-note-ubl.js';
import { generarDebitNoteUbl } from './ubl/debit-note-ubl.js';
import { generarInvoiceUbl } from './ubl/invoice-ubl.js';
import { generarSummaryDocuments } from './ubl/summary-documents.js';
import { generarVoidedDocuments } from './ubl/voided-documents.js';

export interface CertificadoDeFirma {
  pfx: Uint8Array;
  clave: string;
}

export interface DocumentoFirmado {
  /** UTF-8. */
  xml: Uint8Array;
  hash: string;
  /** `RUC-TIPO-SERIE-NUMERO`, sin extensión: el nombre del XML y del ZIP que envía el 51c. */
  nombreArchivo: string;
}

const codificador = new TextEncoder();

/** Factura y boleta van en `Invoice`; la nota de crédito en `CreditNote` y la de débito en `DebitNote` (spec 54). */
const GENERADOR_POR_TIPO: Readonly<Record<TipoDocumentoElectronico, (documento: DocumentoElectronico) => string>> = {
  '01': generarInvoiceUbl,
  '03': generarInvoiceUbl,
  '07': generarCreditNoteUbl,
  '08': generarDebitNoteUbl,
};

export function nombreArchivoSunat({ emisor, tipo, serie, numero }: DocumentoElectronico): string {
  return nombreArchivoCpe({ ruc: emisor.ruc, tipo, serie, numero });
}

/** UBL 2.1 firmado con el .pfx del emisor: lo que el adaptador SUNAT directo comprime y envía. */
export function generarXmlFirmado(documento: DocumentoElectronico, certificado: CertificadoDeFirma): DocumentoFirmado {
  const { xmlFirmado, hash } = firmarXml(GENERADOR_POR_TIPO[documento.tipo](documento), llaveDesdePfx(certificado.pfx, certificado.clave));
  return { xml: codificador.encode(xmlFirmado), hash, nombreArchivo: nombreArchivoSunat(documento) };
}

/** Spec 55: `RUC-RC-AAAAMMDD-n` o `RUC-RA-AAAAMMDD-n`, sin extensión. */
export function nombreArchivoEnvioAsincrono({ emisor, identificador }: DocumentoResumen | DocumentoBaja): string {
  return `${emisor.ruc}-${identificador}`;
}

function firmarEnvioAsincrono(xml: string, documento: DocumentoResumen | DocumentoBaja, certificado: CertificadoDeFirma): DocumentoFirmado {
  const { xmlFirmado, hash } = firmarXml(xml, llaveDesdePfx(certificado.pfx, certificado.clave));
  return { xml: codificador.encode(xmlFirmado), hash, nombreArchivo: nombreArchivoEnvioAsincrono(documento) };
}

/** Spec 55: SummaryDocuments firmado con el .pfx del emisor. */
export function generarResumenFirmado(resumen: DocumentoResumen, certificado: CertificadoDeFirma): DocumentoFirmado {
  return firmarEnvioAsincrono(generarSummaryDocuments(resumen), resumen, certificado);
}

/** Spec 55: VoidedDocuments firmado con el .pfx del emisor. */
export function generarBajaFirmada(baja: DocumentoBaja, certificado: CertificadoDeFirma): DocumentoFirmado {
  return firmarEnvioAsincrono(generarVoidedDocuments(baja), baja, certificado);
}
