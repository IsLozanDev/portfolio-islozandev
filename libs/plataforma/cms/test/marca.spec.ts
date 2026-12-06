import { CONTRASTE_MINIMO_AA, contraste } from '../src/domain/contraste.js';
import { MarcaInvalidaError } from '../src/domain/errores.js';
import { MARCA_POR_DEFECTO, Marca, TIPOGRAFIAS_SITIO, advertenciasDeContraste, type DatosMarca } from '../src/domain/marca.js';

const BLANCO = '#ffffff';
const NEGRO = '#000000';

const datosMarca = (cambios: Partial<DatosMarca> = {}): DatosMarca => ({
  logoArchivoId: null,
  faviconArchivoId: null,
  colorPrimario: '#c0392b',
  colorSecundario: '#2c3e50',
  tipografia: 'Roboto',
  ...cambios,
});

describe('contraste (WCAG 2.1)', () => {
  it('negro contra blanco da 21:1 y un color contra sí mismo 1:1', () => {
    expect(contraste(NEGRO, BLANCO)).toBeCloseTo(21, 5);
    expect(contraste('#c0392b', '#c0392b')).toBeCloseTo(1, 5);
  });

  it('no depende del orden', () => {
    expect(contraste('#f5a623', BLANCO)).toBe(contraste(BLANCO, '#f5a623'));
  });

  it('#c0392b contra blanco pasa AA y #f5a623 queda en 2,0:1', () => {
    expect(contraste('#c0392b', BLANCO)).toBeGreaterThan(CONTRASTE_MINIMO_AA);
    expect(contraste('#f5a623', BLANCO)).toBeCloseTo(2.03, 1);
  });
});

describe('Marca', () => {
  it('guarda los colores en minúsculas', () => {
    const marca = Marca.crear(datosMarca({ colorPrimario: '#C0392B', colorSecundario: '#2C3E50' }));
    expect([marca.colorPrimario, marca.colorSecundario]).toEqual(['#c0392b', '#2c3e50']);
  });

  it('las tipografías son estas seis; la misma lista está en tipografias.spec.ts de cms-ui (spec 83b)', () => {
    expect(TIPOGRAFIAS_SITIO).toEqual(['Roboto', 'Inter', 'Lato', 'Montserrat', 'Poppins', 'Merriweather']);
  });

  it.each(TIPOGRAFIAS_SITIO)('acepta la tipografía %s', (tipografia) => {
    expect(Marca.crear(datosMarca({ tipografia })).tipografia).toBe(tipografia);
  });

  it.each(['Comic Sans', 'roboto', ''])('una tipografía fuera de la lista (%s) da MARCA_INVALIDA', (tipografia) => {
    expect(() => Marca.crear(datosMarca({ tipografia }))).toThrow(MarcaInvalidaError);
  });

  it.each([
    ['colorPrimario', 'c0392b'],
    ['colorPrimario', '#c0392'],
    ['colorPrimario', 'red'],
    ['colorSecundario', '#gggggg'],
    ['colorSecundario', '#2c3e5000'],
  ])('un %s %s fuera de #rrggbb da MARCA_INVALIDA', (campo, color) => {
    expect(() => Marca.crear(datosMarca({ [campo]: color }))).toThrow(MarcaInvalidaError);
  });

  it('la marca por defecto usa Roboto y no advierte', () => {
    expect(MARCA_POR_DEFECTO.tipografia).toBe('Roboto');
    expect(advertenciasDeContraste(MARCA_POR_DEFECTO)).toEqual([]);
  });
});

describe('advertenciasDeContraste (TR-RNF-019)', () => {
  it('un primario #c0392b no advierte', () => {
    expect(advertenciasDeContraste(Marca.crear(datosMarca()))).toEqual([]);
  });

  it('un primario #f5a623 da CONTRASTE_INSUFICIENTE con el color y el contraste obtenido', () => {
    expect(advertenciasDeContraste(Marca.crear(datosMarca({ colorPrimario: '#f5a623' })))).toEqual([
      { codigo: 'CONTRASTE_INSUFICIENTE', campo: 'color_primario', color: '#f5a623', contraste: 2.03 },
    ]);
  });

  it('el secundario nunca advierte, aunque sea casi blanco', () => {
    expect(advertenciasDeContraste(Marca.crear(datosMarca({ colorSecundario: '#fafafa' })))).toEqual([]);
  });
});
