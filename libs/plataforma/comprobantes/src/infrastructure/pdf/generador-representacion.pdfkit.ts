import PDFDocument from 'pdfkit';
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
const ANGULO_MARCA_AGUA = -35;
const OPACIDAD_MARCA_AGUA = 0.15;
const COLOR_MARCA_AGUA = 'red';
const PROPORCION_TAMANO_MARCA_AGUA = 0.16;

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

function agregarPaginaA4(documento: DocumentoPdf): void {
  documento.addPage({ size: [ANCHO_A4, ALTO_A4], margin: SIN_MARGEN });
}

/** Reparte los bloques en páginas A4 sin cortar ninguno. */
function dibujarA4(documento: DocumentoPdf, bloques: readonly Bloque[]): void {
  const limite = ALTO_A4 - MARGEN_A4;
  agregarPaginaA4(documento);
  let y = MARGEN_A4;
  for (const bloque of bloques) {
    if (y + bloque.alto > limite && y > MARGEN_A4) {
      agregarPaginaA4(documento);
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

/** pdfkit con Helvetica estándar (cubre tildes y ñ) y el QR vectorial de qrcode. */
export class GeneradorRepresentacionPdfkit implements GeneradorRepresentacion {
  generar(representacion: RepresentacionImpresa, formato: FormatoRepresentacion): Promise<Uint8Array> {
    const documento = nuevoDocumento(representacion);
    const bytes = bytesDe(documento);
    if (formato === 'A4') dibujarA4(documento, contenidoA4(documento, representacion));
    else dibujarTicket(documento, contenidoTicket(documento, representacion));
    if (representacion.marcaAgua !== null) dibujarMarcaAgua(documento, representacion.marcaAgua);
    documento.end();
    return bytes;
  }
}
