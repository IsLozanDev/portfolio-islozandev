import type { DocumentoElectronico } from '../../../domain/documento-electronico.js';
import { NAMESPACE_CREDIT_NOTE } from './atributos-ubl.js';
import { generarNotaUbl, type EstructuraNota } from './nota-ubl.js';

const CREDIT_NOTE: EstructuraNota = {
  namespace: NAMESPACE_CREDIT_NOTE,
  raiz: 'CreditNote',
  totales: 'cac:LegalMonetaryTotal',
  linea: { linea: 'cac:CreditNoteLine', cantidad: 'cbc:CreditedQuantity' },
};

/** `CreditNote` UBL 2.1 de una nota de crédito (07), sin firmar. */
export function generarCreditNoteUbl(documento: DocumentoElectronico): string {
  return generarNotaUbl(documento, CREDIT_NOTE);
}
