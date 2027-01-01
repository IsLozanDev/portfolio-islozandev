import type { Element } from '@xmldom/xmldom';
import { Decimal, ESCALA_MONTO, ESCALA_TASA } from '../../../domain/comprobante/dinero.js';
import { TEXTO_LEYENDA } from '../../../domain/comprobante/leyendas.js';
import type { DocumentoElectronico, LineaDocumento, TotalesDocumento } from '../../../domain/documento-electronico.js';
import {
  ATRIBUTOS_AFECTACION,
  ATRIBUTOS_CATEGORIA_TRIBUTO,
  ATRIBUTOS_ESTABLECIMIENTO,
  ATRIBUTOS_PAIS,
  ATRIBUTOS_TIPO_PRECIO,
  ATRIBUTOS_TRIBUTO,
  ATRIBUTOS_UBIGEO,
  ATRIBUTOS_UNIDAD,
  atributosDocumentoIdentidad,
  atributosMoneda,
  CODIGO_LEYENDA_MONTO_EN_LETRAS,
  ID_FIRMA,
  PAIS_PERU,
  TIPO_PRECIO_CON_IGV,
} from './atributos-ubl.js';
import type { Atributos, ConstructorXml } from './constructor-xml.js';
import { TRIBUTO_EXONERADO, TRIBUTO_IGV, TRIBUTO_INAFECTO, TRIBUTOS_EMITIDOS, tributoDeAfectacion, type TributoSunat } from './tributos-sunat.js';

const CIEN_POR_CIENTO = Decimal.desdeTexto('100', ESCALA_TASA, 'porcentaje');
const PORCENTAJE_SIN_IGV = '0.00';
const SIN_IMPUESTO = '0.00';
/** Cat. 06: el emisor siempre se identifica con RUC. */
const TIPO_DOCUMENTO_RUC = '6';

const BASE_DEL_TRIBUTO: ReadonlyMap<TributoSunat, keyof TotalesDocumento> = new Map([
  [TRIBUTO_IGV, 'gravado'],
  [TRIBUTO_EXONERADO, 'exonerado'],
  [TRIBUTO_INAFECTO, 'inafecto'],
]);

/** Cómo se llaman la línea y su cantidad en cada documento: `InvoiceLine`/`InvoicedQuantity`, `CreditNoteLine`/`CreditedQuantity`… */
export interface NombresLinea {
  linea: string;
  cantidad: string;
}

export function porcentajeIgv(tasaIgv: string): string {
  return Decimal.desdeTexto(tasaIgv, ESCALA_TASA, 'tasaIgv').multiplicar(CIEN_POR_CIENTO, ESCALA_MONTO).aTexto();
}

/**
 * Lo que comparten `Invoice`, `CreditNote` y `DebitNote` UBL 2.1 de SUNAT: extensión para la firma, referencia a la
 * firma, emisor, adquirente, tributos, totales y líneas. Cada generador decide el orden y lo propio de su documento.
 */
export class BloquesUbl {
  private readonly moneda: Atributos;

  constructor(
    private readonly xml: ConstructorXml,
    private readonly documento: DocumentoElectronico,
  ) {
    this.moneda = atributosMoneda(documento.moneda);
  }

  importe(padre: Element, nombre: string, monto: string): void {
    this.xml.agregar(padre, nombre, monto, this.moneda);
  }

  /** El primer `ext:ExtensionContent` queda vacío para la firma. */
  agregarExtensiones(raiz: Element): void {
    const extension = this.xml.agregar(this.xml.agregar(raiz, 'ext:UBLExtensions'), 'ext:UBLExtension');
    this.xml.agregar(extension, 'ext:ExtensionContent');
  }

  /** Cat. 52: el monto en letras (1000) y después las del comprobante. */
  agregarLeyendas(raiz: Element): void {
    this.leyenda(raiz, CODIGO_LEYENDA_MONTO_EN_LETRAS, this.documento.montoEnLetras);
    for (const codigo of this.documento.leyendas) this.leyenda(raiz, codigo, TEXTO_LEYENDA[codigo]);
  }

  private leyenda(raiz: Element, codigo: string, texto: string): void {
    this.xml.agregar(raiz, 'cbc:Note', texto, { languageLocaleID: codigo });
  }

  agregarReferenciaFirma(raiz: Element): void {
    const { ruc, razonSocial } = this.documento.emisor;
    const firma = this.xml.agregar(raiz, 'cac:Signature');
    this.xml.agregar(firma, 'cbc:ID', ID_FIRMA);
    const firmante = this.xml.agregar(firma, 'cac:SignatoryParty');
    this.xml.agregar(this.xml.agregar(firmante, 'cac:PartyIdentification'), 'cbc:ID', ruc);
    this.xml.agregar(this.xml.agregar(firmante, 'cac:PartyName'), 'cbc:Name', razonSocial);
    const adjunto = this.xml.agregar(firma, 'cac:DigitalSignatureAttachment');
    this.xml.agregar(this.xml.agregar(adjunto, 'cac:ExternalReference'), 'cbc:URI', `#${ID_FIRMA}`);
  }

  agregarEmisor(raiz: Element): void {
    const { ruc, razonSocial, nombreComercial, ubigeo, codigoEstablecimiento, domicilioFiscal } = this.documento.emisor;
    const parte = this.xml.agregar(this.xml.agregar(raiz, 'cac:AccountingSupplierParty'), 'cac:Party');
    this.xml.agregar(this.xml.agregar(parte, 'cac:PartyIdentification'), 'cbc:ID', ruc, atributosDocumentoIdentidad(TIPO_DOCUMENTO_RUC));
    if (nombreComercial !== null) this.xml.agregar(this.xml.agregar(parte, 'cac:PartyName'), 'cbc:Name', nombreComercial);
    const entidad = this.xml.agregar(parte, 'cac:PartyLegalEntity');
    this.xml.agregar(entidad, 'cbc:RegistrationName', razonSocial);
    const direccion = this.xml.agregar(entidad, 'cac:RegistrationAddress');
    this.xml.agregar(direccion, 'cbc:ID', ubigeo, ATRIBUTOS_UBIGEO);
    this.xml.agregar(direccion, 'cbc:AddressTypeCode', codigoEstablecimiento, ATRIBUTOS_ESTABLECIMIENTO);
    this.xml.agregar(this.xml.agregar(direccion, 'cac:AddressLine'), 'cbc:Line', domicilioFiscal);
    this.xml.agregar(this.xml.agregar(direccion, 'cac:Country'), 'cbc:IdentificationCode', PAIS_PERU, ATRIBUTOS_PAIS);
  }

  agregarAdquirente(raiz: Element): void {
    const { tipoDocumento, numero, nombre } = this.documento.adquirente;
    const parte = this.xml.agregar(this.xml.agregar(raiz, 'cac:AccountingCustomerParty'), 'cac:Party');
    this.xml.agregar(this.xml.agregar(parte, 'cac:PartyIdentification'), 'cbc:ID', numero, atributosDocumentoIdentidad(tipoDocumento));
    this.xml.agregar(this.xml.agregar(parte, 'cac:PartyLegalEntity'), 'cbc:RegistrationName', nombre);
  }

  /** Un TaxSubtotal por tributo con al menos una línea, con la base de su afectación. */
  agregarTotalTributos(raiz: Element): void {
    const { totales, lineas } = this.documento;
    const presentes = new Set(lineas.map((linea) => tributoDeAfectacion(linea.afectacionIgv)));
    const totalTributos = this.xml.agregar(raiz, 'cac:TaxTotal');
    this.importe(totalTributos, 'cbc:TaxAmount', totales.igv);
    for (const tributo of TRIBUTOS_EMITIDOS.filter((candidato) => presentes.has(candidato))) {
      const subtotal = this.xml.agregar(totalTributos, 'cac:TaxSubtotal');
      this.importe(subtotal, 'cbc:TaxableAmount', totales[BASE_DEL_TRIBUTO.get(tributo) ?? 'gravado']);
      this.importe(subtotal, 'cbc:TaxAmount', tributo === TRIBUTO_IGV ? totales.igv : SIN_IMPUESTO);
      const categoria = this.xml.agregar(subtotal, 'cac:TaxCategory');
      this.xml.agregar(categoria, 'cbc:ID', tributo.categoria, ATRIBUTOS_CATEGORIA_TRIBUTO);
      this.agregarTributo(categoria, tributo);
    }
  }

  /** `cac:LegalMonetaryTotal` en la factura, la boleta y la NC; `cac:RequestedMonetaryTotal` en la ND. */
  agregarTotales(raiz: Element, nombre: string): void {
    const { gravado, exonerado, inafecto, total } = this.documento.totales;
    const valorVenta = [gravado, exonerado, inafecto]
      .reduce((suma, monto) => suma.sumar(Decimal.desdeTexto(monto, ESCALA_MONTO, 'monto')), Decimal.cero(ESCALA_MONTO))
      .aTexto();
    const totales = this.xml.agregar(raiz, nombre);
    this.importe(totales, 'cbc:LineExtensionAmount', valorVenta);
    this.importe(totales, 'cbc:TaxInclusiveAmount', total);
    this.importe(totales, 'cbc:PayableAmount', total);
  }

  agregarLineas(raiz: Element, nombres: NombresLinea): void {
    for (const linea of this.documento.lineas) this.agregarLinea(raiz, linea, nombres);
  }

  private agregarLinea(raiz: Element, linea: LineaDocumento, nombres: NombresLinea): void {
    const item = this.xml.agregar(raiz, nombres.linea);
    this.xml.agregar(item, 'cbc:ID', String(linea.orden));
    this.xml.agregar(item, nombres.cantidad, linea.cantidad, { unitCode: linea.unidad, ...ATRIBUTOS_UNIDAD });
    this.importe(item, 'cbc:LineExtensionAmount', linea.valorVenta);
    const precio = this.xml.agregar(this.xml.agregar(item, 'cac:PricingReference'), 'cac:AlternativeConditionPrice');
    this.importe(precio, 'cbc:PriceAmount', linea.precioUnitario);
    this.xml.agregar(precio, 'cbc:PriceTypeCode', TIPO_PRECIO_CON_IGV, ATRIBUTOS_TIPO_PRECIO);
    this.agregarTributoLinea(item, linea);
    const producto = this.xml.agregar(item, 'cac:Item');
    this.xml.agregar(producto, 'cbc:Description', linea.descripcion);
    if (linea.codigo !== null) this.xml.agregar(this.xml.agregar(producto, 'cac:SellersItemIdentification'), 'cbc:ID', linea.codigo);
    this.importe(this.xml.agregar(item, 'cac:Price'), 'cbc:PriceAmount', linea.valorUnitario);
  }

  private agregarTributo(categoria: Element, tributo: TributoSunat): void {
    const esquema = this.xml.agregar(categoria, 'cac:TaxScheme');
    this.xml.agregar(esquema, 'cbc:ID', tributo.codigo, ATRIBUTOS_TRIBUTO);
    this.xml.agregar(esquema, 'cbc:Name', tributo.nombre);
    this.xml.agregar(esquema, 'cbc:TaxTypeCode', tributo.tipo);
  }

  private agregarTributoLinea(item: Element, linea: LineaDocumento): void {
    const tributo = tributoDeAfectacion(linea.afectacionIgv);
    const totalTributos = this.xml.agregar(item, 'cac:TaxTotal');
    this.importe(totalTributos, 'cbc:TaxAmount', linea.igv);
    const subtotal = this.xml.agregar(totalTributos, 'cac:TaxSubtotal');
    this.importe(subtotal, 'cbc:TaxableAmount', linea.valorVenta);
    this.importe(subtotal, 'cbc:TaxAmount', linea.igv);
    const categoria = this.xml.agregar(subtotal, 'cac:TaxCategory');
    this.xml.agregar(categoria, 'cbc:ID', tributo.categoria, ATRIBUTOS_CATEGORIA_TRIBUTO);
    this.xml.agregar(categoria, 'cbc:Percent', tributo === TRIBUTO_IGV ? porcentajeIgv(this.documento.tasaIgv) : PORCENTAJE_SIN_IGV);
    this.xml.agregar(categoria, 'cbc:TaxExemptionReasonCode', linea.afectacionIgv, ATRIBUTOS_AFECTACION);
    this.agregarTributo(categoria, tributo);
  }
}
