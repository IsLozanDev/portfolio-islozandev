import { FiltroInvalidoError } from '../src/domain/errores.js';
import { interpretarFiltros } from '../src/domain/filtro-reporte.js';
import { definicionPlat } from './support/definiciones.js';

const SEPTIEMBRE = { desde: '2026-09-01', hasta: '2026-09-30' };

describe('interpretarFiltros (TR-RF-097)', () => {
  const definicion = definicionPlat();
  const errorDe = (valores: Record<string, unknown>) => {
    try {
      interpretarFiltros(definicion, valores);
    } catch (error) {
      return error;
    }
    throw new Error('debía fallar');
  };

  it('convierte los filtros en condiciones: la fecha como rango con el último día incluido', () => {
    expect(interpretarFiltros(definicion, { fecha_emision: SEPTIEMBRE, moneda: 'PEN', estado: 'ACEPTADO' })).toEqual([
      { tipo: 'RANGO_FECHA', columna: 'fecha_emision', desde: '2026-09-01', hastaExclusivo: '2026-10-01' },
      { tipo: 'IGUAL', columna: 'moneda', valor: 'PEN' },
      { tipo: 'IGUAL', columna: 'estado', valor: 'ACEPTADO' },
    ]);
  });

  it('un filtro opcional ausente o null no agrega condición', () => {
    expect(interpretarFiltros(definicion, { fecha_emision: SEPTIEMBRE, moneda: 'USD', tipo: null })).toHaveLength(2);
  });

  it('un filtro obligatorio ausente da FILTRO_INVALIDO con su nombre', () => {
    expect(errorDe({ fecha_emision: SEPTIEMBRE })).toEqual(new FiltroInvalidoError('moneda', 'es obligatorio'));
  });

  it('un filtro no declarado da FILTRO_INVALIDO con su nombre', () => {
    expect(errorDe({ fecha_emision: SEPTIEMBRE, moneda: 'PEN', adquirente: 'x' })).toMatchObject({ code: 'FILTRO_INVALIDO', filtro: 'adquirente' });
  });

  it.each([
    ['fecha_emision', { desde: '2026-09-30', hasta: '2026-09-01' }],
    ['fecha_emision', { desde: '2026-02-30', hasta: '2026-03-01' }],
    ['fecha_emision', '2026-09'],
    ['moneda', 'EUR'],
    ['moneda', 1],
  ])('un valor del tipo equivocado en %s da FILTRO_INVALIDO', (nombre, valor) => {
    expect(errorDe({ fecha_emision: SEPTIEMBRE, moneda: 'PEN', [nombre]: valor })).toMatchObject({ code: 'FILTRO_INVALIDO', filtro: nombre });
  });

  it('valida TEXTO, NUMERO y BOOLEANO por su tipo', () => {
    const filtros = [
      { nombre: 'serie', etiqueta: 'Serie', tipo: 'TEXTO', obligatorio: false },
      { nombre: 'numero', etiqueta: 'Número', tipo: 'NUMERO', obligatorio: false },
      { nombre: 'anulado', etiqueta: 'Anulado', tipo: 'BOOLEANO', obligatorio: false },
    ];
    const otra = definicionPlat({ filtros, orden: [{ columna: 'numero', direccion: 'ASC' }] });

    expect(interpretarFiltros(otra, { serie: "F001'; --", numero: 7, anulado: false })).toEqual([
      { tipo: 'IGUAL', columna: 'serie', valor: "F001'; --" },
      { tipo: 'IGUAL', columna: 'numero', valor: 7 },
      { tipo: 'IGUAL', columna: 'anulado', valor: false },
    ]);
    expect(() => interpretarFiltros(otra, { serie: '' })).toThrow(FiltroInvalidoError);
    expect(() => interpretarFiltros(otra, { numero: '7' })).toThrow(FiltroInvalidoError);
    expect(() => interpretarFiltros(otra, { anulado: 'no' })).toThrow(FiltroInvalidoError);
  });
});
