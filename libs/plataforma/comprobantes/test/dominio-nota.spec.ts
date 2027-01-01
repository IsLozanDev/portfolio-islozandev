import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { Comprobante } from '../src/domain/comprobante/comprobante.js';
import { Decimal, monto } from '../src/domain/comprobante/dinero.js';
import { exigirSerieDeNota, tipoDesdeCodigo } from '../src/domain/comprobante/tipo-comprobante.js';
import {
  DatosComprobanteInvalidosError,
  MonedaDistintaError,
  MontoSuperaSaldoError,
  NotaSobreNotaError,
  NotaTotalConNotasPreviasError,
  OrigenNoAceptadoError,
  SerieNoCorrespondeError,
  TipoCambioInvalidoError,
  TipoNotaNoSoportadoError,
} from '../src/domain/errores.js';
import { EVENTOS_FE } from '../src/domain/eventos-fe.js';
import { prepararNota } from '../src/domain/nota/preparar-nota.js';
import { calcularSaldo, formatearMonto, type NotaDelOrigen } from '../src/domain/nota/saldo.js';
import { formaDeNota } from '../src/domain/nota/tipo-nota.js';
import { registrarEsquemasFe } from '../src/infrastructure/event-schemas.js';
import { comprobante, datosNota, linea, nota, respondido } from './support/comprobante-de-prueba.js';

const credito = (total: string, estado: NotaDelOrigen['estado'] = 'ACEPTADO'): NotaDelOrigen => ({ tipo: 'NOTA_CREDITO', total: monto(total, 't'), estado });
const debito = (total: string): NotaDelOrigen => ({ tipo: 'NOTA_DEBITO', total: monto(total, 't'), estado: 'PENDIENTE_ENVIO' });
const parcial = (cantidad: string, valorUnitario: string) => ({ tipoNota: '07', motivo: 'Devolución por ítem', lineas: [linea(cantidad, valorUnitario)] });

describe('Nota de crédito y de débito: forma, saldo y referencia (TR-RF-055 y 056)', () => {
  it('TR-CA-142: NC 01 sobre F001-00000100 por S/ 118,00 copia sus líneas, nota de 118,00 y saldo 0,00', () => {
    const origen = respondido(comprobante());
    const emitida = nota({}, origen);
    const { datos } = emitida;
    expect([datos.tipo, emitida.numeroFormateado, datos.totales.total.aTexto()]).toEqual(['NOTA_CREDITO', 'F001-00000001', '118.00']);
    expect(datos.lineas.map((fila) => [fila.descripcion, fila.valorVenta.aTexto(), fila.igv.aTexto()])).toEqual(
      origen.datos.lineas.map((fila) => [fila.descripcion, fila.valorVenta.aTexto(), fila.igv.aTexto()]),
    );
    expect(datos.referencia).toEqual({
      comprobanteOrigenId: origen.id,
      tipoOrigen: 'FACTURA',
      serieOrigen: 'F001',
      numeroOrigen: 100,
      tipoNota: '01',
      motivo: 'Anulación de la operación',
    });
    expect([datos.estado, datos.adquirente, datos.moneda, datos.modoEnvio]).toEqual(['PENDIENTE_ENVIO', origen.datos.adquirente, 'PEN', 'INDIVIDUAL']);
    expect(calcularSaldo(origen.datos.totales.total, [credito('118.00', 'PENDIENTE_ENVIO')]).aTexto()).toBe('0.00');
  });

  it('TR-CA-143: con saldo de 18,00, una NC por 50,00 → «El monto supera el saldo disponible del comprobante (S/ 18,00)»', () => {
    const origen = respondido(comprobante());
    const intento = () => nota(parcial('1', '42.37'), origen, [credito('100.00')]);
    expect(intento).toThrow(MontoSuperaSaldoError);
    expect(intento).toThrow('El monto supera el saldo disponible del comprobante (S/ 18,00)');
  });

  it('NC parcial acumulada: con una NC previa de 50,00 entra una de 59,00 (saldo 68,00) y no una de 70,80', () => {
    const origen = respondido(comprobante());
    const previas = [credito('50.00')];
    expect(nota(parcial('1', '50'), origen, previas).datos.totales.total.aTexto()).toBe('59.00');
    expect(() => nota(parcial('1', '60'), origen, previas)).toThrow('(S/ 68,00)');
  });

  it('TR-CA-144: ND 01 por intereses de 25,00 sobre la factura → nota vinculada con el IGV calculado como en la emisión', () => {
    const origen = respondido(comprobante({}, 80));
    const emitida = nota({ tipo: 'NOTA_DEBITO', serie: 'FD01', tipoNota: '01', motivo: 'Intereses por mora', lineas: [linea('1', '25')] }, origen);
    const { totales, referencia } = emitida.datos;
    expect([totales.gravado.aTexto(), totales.igv.aTexto(), totales.total.aTexto()]).toEqual(['25.00', '4.50', '29.50']);
    expect(referencia?.numeroOrigen).toBe(80);
  });

  it('la ND suma al saldo y las notas rechazadas no cuentan', () => {
    const total = monto('118.00', 'total');
    expect(calcularSaldo(total, [credito('118.00'), debito('25.00')]).aTexto()).toBe('25.00');
    expect(calcularSaldo(total, [credito('118.00', 'RECHAZADO')]).aTexto()).toBe('118.00');
    expect(formatearMonto(monto('18', 'x'), 'USD')).toBe('US$ 18,00');
  });

  it('TR-CA-145: una nota sobre una factura RECHAZADA → 409 «Solo se emiten notas sobre comprobantes aceptados»', () => {
    const rechazada = respondido(comprobante(), 'RECHAZADO');
    expect(() => nota({}, rechazada)).toThrow(OrigenNoAceptadoError);
    expect(() => nota({}, rechazada)).toThrow('Solo se emiten notas sobre comprobantes aceptados');
    expect(() => nota({}, comprobante())).toThrow(OrigenNoAceptadoError);
    expect(nota({}, respondido(comprobante(), 'ACEPTADO_CON_OBSERVACIONES')).datos.tipo).toBe('NOTA_CREDITO');
  });

  it('NC total (01, 02 o 06) con una NC viva → error; con una NC rechazada, entra', () => {
    const origen = respondido(comprobante());
    for (const tipoNota of ['01', '02', '06']) {
      expect(() => nota({ tipoNota }, origen, [credito('10.00', 'PENDIENTE_ENVIO')])).toThrow(NotaTotalConNotasPreviasError);
    }
    expect(nota({}, origen, [credito('10.00', 'RECHAZADO')]).datos.totales.total.aTexto()).toBe('118.00');
    expect(() => nota({ lineas: [linea('1', '10')] }, origen)).toThrow(DatosComprobanteInvalidosError);
  });

  it('NC 03 lleva monto 0; con monto, o una parcial sin líneas, falla', () => {
    const origen = respondido(comprobante());
    const correccion = nota({ tipoNota: '03', motivo: 'Corrección de la descripción', lineas: [linea('1', '0')] }, origen);
    expect(correccion.datos.totales.total.esCero()).toBe(true);
    expect(() => nota({ tipoNota: '03', lineas: [linea('1', '1')] }, origen)).toThrow('monto 0');
    expect(() => nota({ tipoNota: '07' }, origen)).toThrow(DatosComprobanteInvalidosError);
    expect(() => nota({ tipo: 'NOTA_DEBITO', tipoNota: '02', lineas: [linea('1', '0')] }, origen)).toThrow('mayor que 0');
  });

  it('formaDeNota: 08, 10, 11, 12 y 13 de NC y 04 de ND → TipoNotaNoSoportadoError', () => {
    for (const tipoNota of ['08', '10', '11', '12', '13']) expect(() => formaDeNota('NOTA_CREDITO', tipoNota)).toThrow(TipoNotaNoSoportadoError);
    expect(() => formaDeNota('NOTA_DEBITO', '04')).toThrow(TipoNotaNoSoportadoError);
    expect([formaDeNota('NOTA_CREDITO', '06'), formaDeNota('NOTA_CREDITO', '03'), formaDeNota('NOTA_CREDITO', '09'), formaDeNota('NOTA_DEBITO', '03')]).toEqual([
      'TOTAL',
      'CORRECCION',
      'PARCIAL',
      'DEBITO',
    ]);
  });

  it('nota sobre nota → error; serie de nota con otra letra → error; moneda distinta → error; motivo de 4 → 400', () => {
    const origen = respondido(comprobante());
    const notaAceptada = respondido(nota({}, origen));
    expect(() => nota({}, notaAceptada)).toThrow(NotaSobreNotaError);
    expect(() => nota({ serie: 'B001' }, origen)).toThrow(SerieNoCorrespondeError);
    expect(() => exigirSerieDeNota('BC01', 'B001')).not.toThrow();
    expect(() => nota({ moneda: 'USD' }, origen)).toThrow(MonedaDistintaError);
    expect(() => nota({ motivo: ' Anul ' }, origen)).toThrow(DatosComprobanteInvalidosError);
    expect(nota({ motivo: '  Anulación  ' }, origen).datos.referencia?.motivo).toBe('Anulación');
    expect(() => prepararNota(datosNota({ motivo: 'x'.repeat(251) }), origen, [])).toThrow(DatosComprobanteInvalidosError);
  });

  it('spec 119: la nota en USD sin tipo de cambio hereda el del origen; con uno propio, lo usa; en PEN no lo acepta', () => {
    const tipoCambio = (texto: string) => Decimal.desdeTexto(texto, 3, 'tipo_cambio');
    const enDolares = respondido(comprobante({ moneda: 'USD', tipoCambio: tipoCambio('3.700') }));
    // Un USD emitido antes del spec 119 no tiene tipo de cambio: solo existe reconstituido desde la base.
    const historico = Comprobante.reconstituir({ ...enDolares.datos, tipoCambio: null });
    const enSoles = respondido(comprobante());

    expect(nota({}, enDolares).datos.tipoCambio?.aTexto()).toBe('3.700');
    expect(nota({ tipoCambio: tipoCambio('3.810') }, enDolares).datos.tipoCambio?.aTexto()).toBe('3.810');
    expect(nota({}, historico).datos.tipoCambio).toBeNull();
    expect(() => nota({ tipoCambio: tipoCambio('3.810') }, enSoles)).toThrow(TipoCambioInvalidoError);
  });

  it('SP-16: la nota copia las leyendas del origen solo si alguna de sus líneas es exonerada', () => {
    const origen = respondido(comprobante({ lineas: [linea('1', '100'), linea('1', '50', 'EXONERADO')], leyendas: ['2001'] }));
    expect(nota({}, origen).datos.leyendas).toEqual(['2001']);
    expect(nota({ tipoNota: '07', lineas: [linea('1', '50', 'EXONERADO')] }, origen).datos.leyendas).toEqual(['2001']);
    expect(nota({ tipoNota: '07', lineas: [linea('1', '50')] }, origen).datos.leyendas).toEqual([]);
  });

  it('la nota de una boleta RESUMEN hereda el modo y la sucursal del origen', () => {
    const boleta = respondido(
      comprobante({ tipo: 'BOLETA', serie: 'B001', modoEnvio: 'RESUMEN', sucursalId: 's2', adquirente: null, lineas: [linea('1', '10')] }),
    );
    const emitida = nota({ serie: 'B001' }, boleta);
    expect([emitida.datos.modoEnvio, emitida.datos.sucursalId, emitida.datos.referencia?.tipoOrigen]).toEqual(['RESUMEN', 's2', 'BOLETA']);
  });

  it('levanta cpe.emitido (tipo 07) y cpe.nota_emitida sin datos del adquirente, los dos con su esquema', () => {
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasFe(validador);
    const origen = respondido(comprobante());
    const eventos = nota({ origen: { producto: 'SAZON', id: 'venta-1' } }, origen).extraerEventos();
    expect(eventos.map((evento) => evento.eventType)).toEqual([EVENTOS_FE.comprobanteEmitido, EVENTOS_FE.notaEmitida]);
    expect(eventos[0]?.payload).toMatchObject({ tipo: '07', serie: 'F001', numero: 1, total: '118.00', estado: 'PENDIENTE_ENVIO' });
    expect(eventos[1]?.payload).toEqual({
      comprobante_id: '0193f3a0-0000-7000-8000-0000000000d1',
      tipo: '07',
      serie: 'F001',
      numero: 1,
      total: '118.00',
      moneda: 'PEN',
      tipo_nota: '01',
      comprobante_origen_id: origen.id,
      serie_origen: 'F001',
      numero_origen: 100,
      origen_producto: 'SAZON',
      origen_id: 'venta-1',
    });
    for (const evento of eventos) expect(() => validador.validate(evento)).not.toThrow();
    expect(() => validador.validate({ ...eventos[1], payload: { ...(eventos[1]?.payload as object), adquirente_numero: '20512345671' } })).toThrow();
  });

  it('cpe.aceptado y cpe.rechazado de una nota pasan su esquema; tipoDesdeCodigo conoce 07 y 08', () => {
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasFe(validador);
    const aceptada = nota();
    aceptada.extraerEventos();
    respondido(aceptada);
    const rechazada = nota({ tipo: 'NOTA_DEBITO', tipoNota: '02', lineas: [linea('1', '5')] });
    rechazada.extraerEventos();
    rechazada.registrarRespuesta(
      { resultado: 'RECHAZADO', codigo: '2116', descripcion: 'Rechazo', observaciones: [], hash: null },
      { xmlArchivoId: null, cdrArchivoId: null },
      new Date(),
    );
    const [evento] = rechazada.extraerEventos();
    expect(evento?.payload).toMatchObject({ tipo: '08' });
    expect(() => validador.validate(evento as never)).not.toThrow();
    expect([tipoDesdeCodigo('07'), tipoDesdeCodigo('08')]).toEqual(['NOTA_CREDITO', 'NOTA_DEBITO']);
  });
});
