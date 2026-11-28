import { armarRepresentacion, type EmpresaImpresa } from '../src/domain/representacion/armar-representacion.js';
import { GeneradorRepresentacionPdfkit } from '../src/infrastructure/pdf/generador-representacion.pdfkit.js';
import { lineasDeNota } from '../src/infrastructure/pdf/textos-impresos.js';
import { comprobante, linea, nota, respondido } from './support/comprobante-de-prueba.js';

const EMPRESA: EmpresaImpresa = {
  ruc: '20601234561',
  razonSocial: 'RESTAURANTE EL SAZÓN SAC',
  nombreComercial: 'EL SAZÓN',
  domicilioFiscal: 'AV. LARCO 123, MIRAFLORES, LIMA',
  telefono: null,
  correo: null,
  sitioWeb: null,
};
const SIN_LEYENDA = { leyendaPie: null };
const CABECERA_PDF = '%PDF-';
const generador = new GeneradorRepresentacionPdfkit();

const credito = () => nota({}, respondido(comprobante()));
const debito = () => nota({ tipo: 'NOTA_DEBITO', serie: 'FD01', tipoNota: '01', motivo: 'Intereses por mora', lineas: [linea('1', '25')] }, respondido(comprobante()));
const representar = (comprobanteImpreso = credito()) => armarRepresentacion(comprobanteImpreso, EMPRESA, SIN_LEYENDA, '6', null);

/** Alto de la única página del ticket, del /MediaBox (no va comprimido). */
function altoDelTicket(pdf: Uint8Array): number {
  const [, alto] = /\/MediaBox \[0 0 [\d.]+ ([\d.]+)\]/.exec(Buffer.from(pdf).toString('latin1')) ?? [];
  return Number(alto);
}

describe('Representación impresa de una nota (spec 54)', () => {
  it('NC: título, «Documento que modifica», tipo de nota con su descripción y motivo; leyenda y QR con el tipo 07', () => {
    const representacion = representar();
    expect(representacion.titulo).toBe('NOTA DE CRÉDITO ELECTRÓNICA');
    expect(representacion.nota).toEqual({ documentoQueModifica: 'F001-00000100', tipoNota: '01 - Anulación de la operación', motivo: 'Anulación de la operación' });
    expect(lineasDeNota(representacion.nota)).toEqual([
      'Documento que modifica: F001-00000100',
      'Tipo de nota: 01 - Anulación de la operación',
      'Motivo: Anulación de la operación',
    ]);
    expect(representacion.leyendas).toContain('Representación impresa de la nota de crédito electrónica');
    expect(representacion.cadenaQr.split('|').slice(0, 3)).toEqual(['20601234561', '07', 'F001']);
  });

  it('ND: título de débito y su tipo; una factura no lleva bloque de nota', () => {
    const representacion = representar(debito());
    expect([representacion.titulo, representacion.nota?.tipoNota]).toEqual(['NOTA DE DÉBITO ELECTRÓNICA', '01 - Intereses por mora']);
    const factura = representar(respondido(comprobante()));
    expect([factura.titulo, factura.nota, lineasDeNota(factura.nota)]).toEqual(['FACTURA ELECTRÓNICA', null, []]);
  });

  it('A4 y ticket de una nota se generan; el ticket crece con el bloque de la nota', async () => {
    for (const formato of ['A4', 'TICKET80'] as const) {
      const pdf = await generador.generar(representar(), formato);
      expect(Buffer.from(pdf).toString('latin1').startsWith(CABECERA_PDF)).toBe(true);
    }
    const ticketFactura = altoDelTicket(await generador.generar(representar(respondido(comprobante())), 'TICKET80'));
    const ticketNota = altoDelTicket(await generador.generar(representar(), 'TICKET80'));
    expect(ticketNota).toBeGreaterThan(ticketFactura);
  });
});
