import { ANIO_MINIMO_CUMPLIMIENTO, anioValido } from './rango-anios';

const ANIO_ACTUAL = 2026;

describe('anioValido (spec 67b)', () => {
  it('acepta un año entre 2000 y el actual', () => {
    expect(anioValido('2025', ANIO_ACTUAL)).toBe(2025);
    expect(anioValido(String(ANIO_MINIMO_CUMPLIMIENTO), ANIO_ACTUAL)).toBe(2000);
    expect(anioValido('2026', ANIO_ACTUAL)).toBe(2026);
  });

  it('sin parámetro, no numérico o fuera de rango da el actual', () => {
    for (const texto of [null, undefined, '', 'abc', '2025.5', ' 2025', '1999', '2027', '99999']) {
      expect(anioValido(texto, ANIO_ACTUAL)).toBe(ANIO_ACTUAL);
    }
  });
});
