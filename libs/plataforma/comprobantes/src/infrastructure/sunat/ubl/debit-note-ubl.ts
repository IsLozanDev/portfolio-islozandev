import type { DocumentoElectronico } from '../../../domain/documento-electronico.js';
import { NAMESPACE_DEBIT_NOTE } from './atributos-ubl.js';
import { generarNotaUbl, type EstructuraNota } from './nota-ubl.js';

/** La ND lleva el total en `RequestedMonetaryTotal`, no en `LegalMonetaryTotal`. */
const DEBIT_NOTE: EstructuraNota = {
  namespace: NAMESPACE_DEBIT_NOTE,
  raiz: 'DebitNote',
  totales: 'cac:RequestedMonetaryTotal',
  linea: { linea: 'cac:DebitNoteLine', cantidad: 'cbc:DebitedQuantity' },
};

/** `DebitNote` UBL 2.1 de una nota de débito (08), sin firmar. */
export function generarDebitNoteUbl(documento: DocumentoElectronico): string {
  return generarNotaUbl(documento, DEBIT_NOTE);
}
