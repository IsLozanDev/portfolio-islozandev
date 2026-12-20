import { CONTRASTE_MINIMO_AA, contraste, contrasteInsuficiente, esColorValido, FONDO_SITIO, TEXTO_CLARO, TEXTO_OSCURO, textoLegibleSobre } from './contraste';

const NEGRO = '#000000';

describe('contraste (WCAG 2.1, los mismos valores que la prueba del back)', () => {
  it('negro sobre blanco es 21:1 y un color consigo mismo 1:1', () => {
    expect(contraste(NEGRO, FONDO_SITIO)).toBeCloseTo(21, 5);
    expect(contraste('#c0392b', '#c0392b')).toBeCloseTo(1, 5);
  });

  it('no depende del orden', () => {
    expect(contraste('#f5a623', FONDO_SITIO)).toBe(contraste(FONDO_SITIO, '#f5a623'));
  });

  it('#c0392b pasa AA y #f5a623 queda en 2,0:1; acepta mayúsculas', () => {
    expect(contraste('#c0392b', FONDO_SITIO)).toBeGreaterThan(CONTRASTE_MINIMO_AA);
    expect(contraste('#f5a623', FONDO_SITIO)).toBeCloseTo(2.03, 1);
    expect(contraste('#F5A623', FONDO_SITIO)).toBeCloseTo(2.03, 1);
  });

  it('el gris #777777 queda justo debajo de 4,5:1', () => {
    expect(contraste('#777777', FONDO_SITIO)).toBeCloseTo(4.48, 2);
  });
});

describe('contrasteInsuficiente', () => {
  it('devuelve el contraste del primario si no llega a AA; null si llega o el color no es válido', () => {
    expect(contrasteInsuficiente('#f5a623')).toBeCloseTo(2.03, 1);
    expect(contrasteInsuficiente('#047857')).toBeNull();
    expect(contrasteInsuficiente('#f5a6')).toBeNull();
  });
});

describe('textoLegibleSobre', () => {
  it('blanco sobre colores oscuros y negro sobre claros', () => {
    expect(textoLegibleSobre('#047857')).toBe(TEXTO_CLARO);
    expect(textoLegibleSobre('#0f172a')).toBe(TEXTO_CLARO);
    expect(textoLegibleSobre('#f5a623')).toBe(TEXTO_OSCURO);
    expect(textoLegibleSobre('#ffffff')).toBe(TEXTO_OSCURO);
  });
});

describe('esColorValido', () => {
  it.each(['#047857', '#C0392B'])('acepta %s', (color) => {
    expect(esColorValido(color)).toBe(true);
  });

  it.each(['#c0392', '#gggggg', '#2c3e5000', '047857', ''])('rechaza %s', (color) => {
    expect(esColorValido(color)).toBe(false);
  });
});
