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

/** Datos listos para dibujar: textos ya formateados, sin dependencias del comprobante ni de pdfkit. */
export interface RepresentacionImpresa {
  emisor: EmisorImpreso;
  /** «FACTURA ELECTRÓNICA» o «BOLETA DE VENTA ELECTRÓNICA». */
  titulo: string;
  /** «F001-00000123». */
  serieNumero: string;
  /** «25/11/2026». */
  fechaEmision: string;
  moneda: string;
  formaPago: string;
  adquirente: AdquirenteImpreso;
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
