/** Lo que se imprime del emisor. El teléfono ya va con el formato nacional de ORG. */
export interface EmisorImpreso {
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  domicilioFiscal: string | null;
  telefono: string | null;
  correo: string | null;
  sitioWeb: string | null;
  /** jpeg o png (spec 17d); null si la empresa no tiene logo o no se pudo leer. */
  logo: Uint8Array | null;
  /** TR-CA-156: lo que va en el lugar del logo si no lo hay o no se puede dibujar. */
  nombreEnLugarDelLogo: string;
}

export interface AdquirenteImpreso {
  nombre: string;
  /** «RUC 20512345671» o «DNI 45781236»; null para clientes varios (DOC_0). */
  documento: string | null;
}

export interface LineaImpresa {
  cantidad: string;
  unidad: string;
  codigo: string | null;
  descripcion: string;
  precioUnitario: string;
  importe: string;
}

export interface FilaTotal {
  etiqueta: string;
  importe: string;
}

export interface CuotaImpresa {
  numero: string;
  monto: string;
  fechaVencimiento: string;
}

export type MarcaAgua = 'ANULADO';

/** Lo que imprime una nota (spec 54) sobre el comprobante que modifica. */
export interface NotaImpresa {
  /** «F001-00000100». */
  documentoQueModifica: string;
  /** «01 - Anulación de la operación». */
  tipoNota: string;
  motivo: string;
}

/** Datos listos para dibujar: textos ya formateados, sin dependencias del comprobante ni de pdfkit. */
export interface RepresentacionImpresa {
  emisor: EmisorImpreso;
  /** «FACTURA ELECTRÓNICA», «BOLETA DE VENTA ELECTRÓNICA», «NOTA DE CRÉDITO ELECTRÓNICA» o «NOTA DE DÉBITO ELECTRÓNICA». */
  titulo: string;
  /** «F001-00000123». */
  serieNumero: string;
  /** «25/11/2026». */
  fechaEmision: string;
  moneda: string;
  formaPago: string;
  adquirente: AdquirenteImpreso;
  /** null si no es una nota. */
  nota: NotaImpresa | null;
  lineas: LineaImpresa[];
  /** Solo las que tienen importe, más el IGV y el total. */
  totales: FilaTotal[];
  /** Vacío al contado. */
  cuotas: CuotaImpresa[];
  leyendas: string[];
  /** Null hasta la respuesta de SUNAT. */
  hash: string | null;
  cadenaQr: string;
  marcaAgua: MarcaAgua | null;
}
