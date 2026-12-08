import { Decimal } from '../src/domain/comprobante/dinero.js';
import { exigirTipoCambio, tipoCambioDeNota, tipoCambioDesdeTexto } from '../src/domain/comprobante/tipo-cambio.js';
import { DatosComprobanteInvalidosError, PeriodoInvalidoError, TipoCambioInvalidoError } from '../src/domain/errores.js';
import { nombreArchivoRegistro } from '../src/domain/registro-ventas/archivo-registro.js';
import { armarLineaRvie, CAMPOS_RVIE, fechaSunat, nombreArchivoRvie, type ContextoLineaRvie } from '../src/domain/registro-ventas/estructura-rvie.js';
import { filaDelRegistro, type ComprobanteDelRegistro } from '../src/domain/registro-ventas/fila-registro-ventas.js';
import { esAnteriorAlPeriodo, validarPeriodo } from '../src/domain/registro-ventas/periodo.js';
import { AcumuladorResumen } from '../src/domain/registro-ventas/resumen-registro.js';
import { comprobanteDelRegistro } from './support/dobles-registro-ventas.js';

const RUC = '20601234561';
const NOVIEMBRE = validarPeriodo('2026-11');
const CONTEXTO: ContextoLineaRvie = { generador: { ruc: RUC, razonSocial: 'EMPRESA DE PRUEBA SAC' }, periodo: NOVIEMBRE };
const CAMPOS_DEL_ANEXO = 33;
const CODIGO_RUC = '6';

const linea = (comprobante: ComprobanteDelRegistro, tipoDocumento = CODIGO_RUC) => armarLineaRvie(filaDelRegistro(comprobante, tipoDocumento), CONTEXTO);
/** Campo `numero` (1 a 33) de la línea. */
const campo = (texto: string, numero: number) => texto.split('|')[numero - 1];
const tc = (texto: string) => Decimal.desdeTexto(texto, 3, 'tipo_cambio');

describe('Periodo del registro de ventas (spec 119)', () => {
  it('AAAA-MM da el formato SUNAT y los días extremos, también en febrero bisiesto', () => {
    expect(NOVIEMBRE).toEqual({ texto: '2026-11', sunat: '202611', primerDia: '2026-11-01', ultimoDia: '2026-11-30' });
    expect(validarPeriodo('2028-02').ultimoDia).toBe('2028-02-29');
    expect(validarPeriodo('2026-12').ultimoDia).toBe('2026-12-31');
  });

  it.each(['2026-13', '2026-00', '202611', '2026-1', '26-11', '', '2026-11-01'])('«%s» → PERIODO_INVALIDO (422)', (texto) => {
    expect(() => validarPeriodo(texto)).toThrow(PeriodoInvalidoError);
  });

  it('una fecha anterior al primer día es de un periodo anterior', () => {
    expect(esAnteriorAlPeriodo('2026-10-31', NOVIEMBRE)).toBe(true);
    expect(esAnteriorAlPeriodo('2026-11-01', NOVIEMBRE)).toBe(false);
  });
});

describe('Línea del TXT de reemplazo RVIE (spec 119, R.S. 112-2021 Anexo 3 con la R.S. 138-2023)', () => {
  it('la tabla tiene los 33 campos del anexo, numerados en orden', () => {
    expect(CAMPOS_RVIE.map((definido) => definido.numero)).toEqual(Array.from({ length: CAMPOS_DEL_ANEXO }, (_, indice) => indice + 1));
  });

  it('factura en PEN: 33 campos separados por |, sin palote de cierre ni CLU', () => {
    const texto = linea(comprobanteDelRegistro({ numero: 25 }));

    expect(texto).toBe(
      [
        RUC, 'EMPRESA DE PRUEBA SAC', '202611', '', '05/11/2026', '', '01', 'F001', '25', '',
        CODIGO_RUC, '20512345678', 'CLIENTE SAC', '0.00', '100.00', '0.00', '18.00', '0.00', '0.00', '0.00',
        '0.00', '0.00', '0.00', '0.00', '0.00', '118.00', 'PEN', '', '', '', '', '', '',
      ].join('|'),
    );
    expect(texto.split('|')).toHaveLength(CAMPOS_DEL_ANEXO);
  });

  it('boleta con DNI, exonerado e inafecto', () => {
    const boleta = comprobanteDelRegistro({
      tipo: '03',
      serie: 'B001',
      numero: 7,
      adquirente: { tipoDocumento: 'DNI', numero: '45678912', nombre: 'ANA PÉREZ' },
      totales: { gravado: '50.00', exonerado: '20.00', inafecto: '5.00', igv: '9.00', total: '84.00' },
    });
    const texto = linea(boleta, '1');

    expect([7, 8, 9, 11, 12, 13].map((numero) => campo(texto, numero))).toEqual(['03', 'B001', '7', '1', '45678912', 'ANA PÉREZ']);
    expect([15, 17, 19, 20, 26].map((numero) => campo(texto, numero))).toEqual(['50.00', '9.00', '20.00', '5.00', '84.00']);
  });

  it('nota de crédito del mismo periodo: montos negativos en 15 y 17 y referencia del origen en 29 a 32', () => {
    const nota = comprobanteDelRegistro({
      tipo: '07',
      serie: 'F001',
      numero: 3,
      fechaEmision: '2026-11-20',
      origen: { tipo: '01', serie: 'F001', numero: 25, fechaEmision: '2026-11-05' },
    });
    const texto = linea(nota);

    expect([15, 16, 17, 18, 26].map((numero) => campo(texto, numero))).toEqual(['-100.00', '0.00', '-18.00', '0.00', '-118.00']);
    expect([29, 30, 31, 32].map((numero) => campo(texto, numero))).toEqual(['05/11/2026', '01', 'F001', '25']);
    expect(texto.split('|')).toHaveLength(CAMPOS_DEL_ANEXO);
  });

  it('nota de crédito de un comprobante de un periodo anterior: va como descuento en 16 y 18', () => {
    const nota = comprobanteDelRegistro({ tipo: '07', origen: { tipo: '01', serie: 'F001', numero: 9, fechaEmision: '2026-10-30' } });
    const texto = linea(nota);

    expect([15, 16, 17, 18, 26].map((numero) => campo(texto, numero))).toEqual(['0.00', '-100.00', '0.00', '-18.00', '-118.00']);
    expect(campo(texto, 29)).toBe('30/10/2026');
  });

  it('nota de débito: montos positivos con la referencia', () => {
    const nota = comprobanteDelRegistro({ tipo: '08', origen: { tipo: '01', serie: 'F001', numero: 9, fechaEmision: '2026-10-30' } });
    const texto = linea(nota);

    expect([15, 17, 26, 30, 32].map((numero) => campo(texto, numero))).toEqual(['100.00', '18.00', '118.00', '01', '9']);
  });

  it('anulado: sale con los montos en 0.00', () => {
    const texto = linea(comprobanteDelRegistro({ estado: 'ANULADO' }));

    expect(texto.split('|').slice(13, 26)).toEqual(Array.from({ length: 13 }, () => '0.00'));
  });

  it('USD con tipo de cambio de tres decimales; USD histórico sin él, con el campo 28 vacío', () => {
    const conTipoCambio = linea(comprobanteDelRegistro({ moneda: 'USD', tipoCambio: '3.752' }));
    const historico = linea(comprobanteDelRegistro({ moneda: 'USD', tipoCambio: null }));

    expect([27, 28].map((numero) => campo(conTipoCambio, numero))).toEqual(['USD', '3.752']);
    expect([27, 28].map((numero) => campo(historico, numero))).toEqual(['USD', '']);
  });

  it('un palote o salto de línea en un nombre se cambia por un espacio para no romper la línea', () => {
    const texto = linea(comprobanteDelRegistro({ adquirente: { tipoDocumento: 'RUC', numero: '20512345678', nombre: 'A|B\r\nC' } }));

    expect(campo(texto, 13)).toBe('A B  C');
    expect(texto.split('|')).toHaveLength(CAMPOS_DEL_ANEXO);
  });

  it('fecha en DD/MM/AAAA', () => {
    expect(fechaSunat('2026-01-09')).toBe('09/01/2026');
  });
});

describe('Nombre del archivo (spec 119, tabla 6 del Anexo 1)', () => {
  it('LE + RUC + AAAAMM + 00 + 140400 + 02 + 1 + contenido + 1 + 2 .txt', () => {
    expect(nombreArchivoRvie(RUC, NOVIEMBRE, true)).toBe('LE2060123456120261100140400021112.txt');
  });

  it('TR-CA-162: sin operaciones, el indicador de contenido es 0', () => {
    expect(nombreArchivoRvie(RUC, NOVIEMBRE, false)).toBe('LE2060123456120261100140400021012.txt');
  });

  it('el XLSX se llama registro-ventas-{ruc}-{periodo}.xlsx', () => {
    expect(nombreArchivoRegistro('XLSX', RUC, NOVIEMBRE, true)).toBe('registro-ventas-20601234561-2026-11.xlsx');
    expect(nombreArchivoRegistro('SIRE_TXT', RUC, NOVIEMBRE, false)).toBe('LE2060123456120261100140400021012.txt');
  });
});

describe('Resumen del registro (spec 119)', () => {
  it('cuenta y suma en PEN por tipo; la NC resta; el USD se convierte con su tipo de cambio; el anulado cuenta en cero', () => {
    const acumulador = new AcumuladorResumen();
    const filas = [
      comprobanteDelRegistro(),
      comprobanteDelRegistro({ numero: 2, moneda: 'USD', tipoCambio: '3.750' }),
      comprobanteDelRegistro({ numero: 3, estado: 'ANULADO' }),
      comprobanteDelRegistro({ tipo: '03', serie: 'B001' }),
      comprobanteDelRegistro({ tipo: '07', origen: { tipo: '01', serie: 'F001', numero: 1, fechaEmision: '2026-11-05' } }),
    ].map((comprobante) => filaDelRegistro(comprobante, CODIGO_RUC));

    acumulador.agregar(filas.slice(0, 2));
    acumulador.agregar(filas.slice(2));
    const resumen = acumulador.resumen(4);

    expect(resumen.porTipo.map(({ tipo, cantidad, montos }) => [tipo, cantidad, montos.gravado.aTexto(), montos.igv.aTexto(), montos.total.aTexto()])).toEqual([
      ['01', 3, '475.00', '85.50', '560.50'],
      ['03', 1, '100.00', '18.00', '118.00'],
      ['07', 1, '-100.00', '-18.00', '-118.00'],
    ]);
    expect(resumen).toMatchObject({ cantidad: 5, sinTipoCambio: 0, pendientesExcluidos: 4 });
  });

  it('un USD sin tipo de cambio cuenta, pero sus montos no suman en PEN', () => {
    const acumulador = new AcumuladorResumen();
    acumulador.agregar([filaDelRegistro(comprobanteDelRegistro({ moneda: 'USD', tipoCambio: null }), CODIGO_RUC)]);
    const resumen = acumulador.resumen(0);

    expect(resumen.porTipo).toEqual([expect.objectContaining({ tipo: '01', cantidad: 1 })]);
    expect(resumen.porTipo[0].montos.total.aTexto()).toBe('0.00');
    expect(resumen.sinTipoCambio).toBe(1);
  });

  it('periodo vacío: sin tipos ni cantidad', () => {
    expect(new AcumuladorResumen().resumen(2)).toEqual({ porTipo: [], cantidad: 0, sinTipoCambio: 0, pendientesExcluidos: 2 });
  });
});

describe('Tipo de cambio de la emisión (spec 119)', () => {
  it('en USD es obligatorio y mayor que cero; en PEN no se acepta', () => {
    expect(exigirTipoCambio('USD', tc('3.750'))?.aTexto()).toBe('3.750');
    expect(exigirTipoCambio('PEN', null)).toBeNull();
    expect(() => exigirTipoCambio('USD', null)).toThrow(TipoCambioInvalidoError);
    expect(() => exigirTipoCambio('USD', tc('0'))).toThrow(TipoCambioInvalidoError);
    expect(() => exigirTipoCambio('PEN', tc('3.750'))).toThrow(TipoCambioInvalidoError);
  });

  it('la nota hereda el del origen si no lo recibe; si lo recibe, se valida', () => {
    expect(tipoCambioDeNota('USD', null, tc('3.700'))?.aTexto()).toBe('3.700');
    expect(tipoCambioDeNota('USD', null, null)).toBeNull();
    expect(tipoCambioDeNota('USD', tc('3.800'), tc('3.700'))?.aTexto()).toBe('3.800');
    expect(() => tipoCambioDeNota('PEN', tc('3.800'), null)).toThrow(TipoCambioInvalidoError);
  });

  it('el texto admite hasta 3 decimales y 7 enteros', () => {
    expect(tipoCambioDesdeTexto('3.75', 'tipo_cambio').aTexto()).toBe('3.750');
    for (const invalido of ['3.7501', '-3.75', 'abc', '12345678']) {
      expect(() => tipoCambioDesdeTexto(invalido, 'tipo_cambio')).toThrow(DatosComprobanteInvalidosError);
    }
  });
});
