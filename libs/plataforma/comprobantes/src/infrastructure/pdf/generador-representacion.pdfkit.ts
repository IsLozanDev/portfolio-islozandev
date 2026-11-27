import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { GeneradorRepresentacion } from '../../application/ports/generador-representacion.js';
import type { FormatoRepresentacion } from '../../domain/representacion/formato-representacion.js';
import type { MarcaAgua, RepresentacionImpresa } from '../../domain/representacion/representacion-impresa.js';
import { FUENTE_NEGRITA, type Bloque, type DocumentoPdf } from './bloques-pdf.js';
import { ALTO_A4, ANCHO_A4, contenidoA4, MARGEN_A4 } from './disposicion-a4.js';
import { ANCHO_TICKET, contenidoTicket, MARGEN_VERTICAL_TICKET } from './disposicion-ticket.js';

/** Las páginas van sin margen: cada disposición pone los suyos y pdfkit no salta de página por su cuenta. */
const SIN_MARGEN = 0;
/** Holgura del alto del ticket: el redondeo de pdfkit no debe empujar la última línea a otra página. */
const HOLGURA_TICKET = 2;
const NIVEL_CORRECCION_QR = 'M';
const ESCALA_QR = 6;
const MARGEN_QR = 1;
const ANGULO_MARCA_AGUA = -35;
const OPACIDAD_MARCA_AGUA = 0.15;
const COLOR_MARCA_AGUA = 'red';
const PROPORCION_TAMANO_MARCA_AGUA = 0.16;

/** PNG del QR (TR-RF-061) con nivel de corrección M. */
export function pngDelQr(cadena: string): Promise<Buffer> {
  return QRCode.toBuffer(cadena, { type: 'png', errorCorrectionLevel: NIVEL_CORRECCION_QR, scale: ESCALA_QR, margin: MARGEN_QR });
}

function nuevoDocumento(representacion: RepresentacionImpresa): DocumentoPdf {
  return new PDFDocument({ autoFirstPage: false, bufferPages: true, info: { Title: representacion.serieNumero } });
}

function bytesDe(documento: DocumentoPdf): Promise<Uint8Array> {
  const partes: Buffer[] = [];
  return new Promise((resolver, rechazar) => {
    documento.on('data', (parte: Buffer) => partes.push(parte));
    documento.on('end', () => resolver(Buffer.concat(partes)));
    documento.on('error', rechazar);
  });
}

/** Reparte los bloques en páginas A4 sin cortar ninguno. */
function dibujarA4(documento: DocumentoPdf, bloques: readonly Bloque[]): void {
  const limite = ALTO_A4 - MARGEN_A4;
  documento.addPage({ size: [ANCHO_A4, ALTO_A4], margin: SIN_MARGEN });
  let y = MARGEN_A4;
  for (const bloque of bloques) {
    if (y + bloque.alto > limite && y > MARGEN_A4) {
      documento.addPage({ size: [ANCHO_A4, ALTO_A4], margin: SIN_MARGEN });
      y = MARGEN_A4;
    }
    bloque.dibujar(documento, y);
    y += bloque.alto;
  }
}

/** Una sola página de 80 mm con el alto medido del contenido. */
function dibujarTicket(documento: DocumentoPdf, contenido: Bloque): void {
  const alto = contenido.alto + MARGEN_VERTICAL_TICKET * 2 + HOLGURA_TICKET;
  documento.addPage({ size: [ANCHO_TICKET, alto], margin: SIN_MARGEN });
  contenido.dibujar(documento, MARGEN_VERTICAL_TICKET);
}

function dibujarMarcaAgua(documento: DocumentoPdf, marca: MarcaAgua): void {
  const { start, count } = documento.bufferedPageRange();
  for (let pagina = start; pagina < start + count; pagina++) {
    const { width, height } = documento.switchToPage(pagina);
    const tamano = width * PROPORCION_TAMANO_MARCA_AGUA;
    documento.save();
    documento.rotate(ANGULO_MARCA_AGUA, { origin: [width / 2, height / 2] });
    documento
      .font(FUENTE_NEGRITA)
      .fontSize(tamano)
      .fillColor(COLOR_MARCA_AGUA)
      .fillOpacity(OPACIDAD_MARCA_AGUA)
      .text(marca, 0, height / 2 - tamano / 2, { width, align: 'center', lineBreak: false });
    documento.restore();
  }
}

/** pdfkit con Helvetica estándar (cubre tildes y ñ) y qrcode. */
export class GeneradorRepresentacionPdfkit implements GeneradorRepresentacion {
  async generar(representacion: RepresentacionImpresa, formato: FormatoRepresentacion): Promise<Uint8Array> {
    const qr = await pngDelQr(representacion.cadenaQr);
    const documento = nuevoDocumento(representacion);
    const bytes = bytesDe(documento);
    if (formato === 'A4') dibujarA4(documento, contenidoA4(documento, representacion, qr));
    else dibujarTicket(documento, contenidoTicket(documento, representacion, qr));
    if (representacion.marcaAgua !== null) dibujarMarcaAgua(documento, representacion.marcaAgua);
    documento.end();
    return bytes;
  }
}
