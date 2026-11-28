import type { Element } from '@xmldom/xmldom';
import { formatearNumero } from '../../../domain/comprobante/tipo-comprobante.js';
import type { DocumentoElectronico } from '../../../domain/documento-electronico.js';
import {
  ATRIBUTOS_MONEDA,
  ATRIBUTOS_VERSION_ESTRUCTURA,
  atributosTipoDocumento,
  CODIGO_LEYENDA_MONTO_EN_LETRAS,
  DIGITOS_CUOTA,
  ID_FORMA_PAGO,
  MEDIO_PAGO_CONTADO,
  MEDIO_PAGO_CREDITO,
  NAMESPACE_INVOICE,
  NAMESPACES_INVOICE,
  PREFIJO_CUOTA,
  VERSION_ESTRUCTURA,
  VERSION_UBL,
} from './atributos-ubl.js';
import { BloquesUbl } from './bloques-ubl.js';
import { ConstructorXml } from './constructor-xml.js';

const RAIZ = 'Invoice';
const LINEA = { linea: 'cac:InvoiceLine', cantidad: 'cbc:InvoicedQuantity' } as const;
const TOTALES = 'cac:LegalMonetaryTotal';

/**
 * `Invoice` UBL 2.1 de factura (01) o boleta (03), sin firmar: el primer `ext:ExtensionContent` queda vacío para la
 * firma. Se arma con DOM, nunca concatenando texto.
 */
export function generarInvoiceUbl(documento: DocumentoElectronico): string {
  return new GeneradorInvoice(documento).generar();
}

class GeneradorInvoice {
  private readonly xml = new ConstructorXml(NAMESPACE_INVOICE, RAIZ, NAMESPACES_INVOICE);
  private readonly bloques: BloquesUbl;

  constructor(private readonly documento: DocumentoElectronico) {
    this.bloques = new BloquesUbl(this.xml, documento);
  }

  generar(): string {
    const raiz = this.xml.raiz;
    this.bloques.agregarExtensiones(raiz);
    this.agregarCabecera(raiz);
    this.bloques.agregarReferenciaFirma(raiz);
    this.bloques.agregarEmisor(raiz);
    this.bloques.agregarAdquirente(raiz);
    this.agregarFormaPago(raiz);
    this.bloques.agregarTotalTributos(raiz);
    this.bloques.agregarTotales(raiz, TOTALES);
    this.bloques.agregarLineas(raiz, LINEA);
    return this.xml.serializar();
  }

  private agregarCabecera(raiz: Element): void {
    const { tipo, serie, numero, fechaEmision, horaEmision, tipoOperacion, montoEnLetras, moneda, lineas } = this.documento;
    this.xml.agregar(raiz, 'cbc:UBLVersionID', VERSION_UBL);
    this.xml.agregar(raiz, 'cbc:CustomizationID', VERSION_ESTRUCTURA, ATRIBUTOS_VERSION_ESTRUCTURA);
    this.xml.agregar(raiz, 'cbc:ID', formatearNumero(serie, numero));
    this.xml.agregar(raiz, 'cbc:IssueDate', fechaEmision);
    this.xml.agregar(raiz, 'cbc:IssueTime', horaEmision);
    this.xml.agregar(raiz, 'cbc:InvoiceTypeCode', tipo, atributosTipoDocumento(tipoOperacion));
    this.xml.agregar(raiz, 'cbc:Note', montoEnLetras, { languageLocaleID: CODIGO_LEYENDA_MONTO_EN_LETRAS });
    this.xml.agregar(raiz, 'cbc:DocumentCurrencyCode', moneda, ATRIBUTOS_MONEDA);
    this.xml.agregar(raiz, 'cbc:LineCountNumeric', String(lineas.length));
  }

  /** Contado: un nodo. Crédito: el monto pendiente y una `CuotaNNN` por cuota con su vencimiento. */
  private agregarFormaPago(raiz: Element): void {
    const { formaPago, cuotas, totales } = this.documento;
    const terminos = this.xml.agregar(raiz, 'cac:PaymentTerms');
    this.xml.agregar(terminos, 'cbc:ID', ID_FORMA_PAGO);
    if (formaPago === 'CONTADO') {
      this.xml.agregar(terminos, 'cbc:PaymentMeansID', MEDIO_PAGO_CONTADO);
      return;
    }
    this.xml.agregar(terminos, 'cbc:PaymentMeansID', MEDIO_PAGO_CREDITO);
    this.bloques.importe(terminos, 'cbc:Amount', totales.total);
    for (const cuota of cuotas) {
      const terminosCuota = this.xml.agregar(raiz, 'cac:PaymentTerms');
      this.xml.agregar(terminosCuota, 'cbc:ID', ID_FORMA_PAGO);
      this.xml.agregar(terminosCuota, 'cbc:PaymentMeansID', `${PREFIJO_CUOTA}${String(cuota.numero).padStart(DIGITOS_CUOTA, '0')}`);
      this.bloques.importe(terminosCuota, 'cbc:Amount', cuota.monto);
      this.xml.agregar(terminosCuota, 'cbc:PaymentDueDate', cuota.fechaVencimiento);
    }
  }
}
