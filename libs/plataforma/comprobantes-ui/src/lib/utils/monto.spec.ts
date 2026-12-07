import {
  aUnidades,
  deUnidades,
  ESCALA_MONTO,
  ESCALA_UNITARIO,
  formatoCantidad,
  formatoMonto,
  formatoPorcentaje,
  multiplicarRedondeando,
  recortarDecimales,
} from './monto';

describe('formatoMonto', () => {
  it.each([
    ['236.00', 'PEN', 'S/ 236,00'],
    ['1416.00', 'PEN', 'S/ 1 416,00'],
    ['1234567.50', 'USD', 'US$ 1 234 567,50'],
    ['35', 'PEN', 'S/ 35'],
  ] as const)('%s %s → %s', (total, moneda, esperado) => {
    expect(formatoMonto(total, moneda)).toBe(esperado);
  });
});

describe('aritmética exacta de montos (spec 58b)', () => {
  it.each([
    ['22.0000', ESCALA_UNITARIO, 220_000n],
    ['40,5', ESCALA_MONTO, 4050n],
    [' 290 ', ESCALA_MONTO, 29_000n],
    ['0.1800', ESCALA_UNITARIO, 1800n],
  ] as const)('aUnidades(%s, %i) → %s', (texto, escala, esperado) => {
    expect(aUnidades(texto, escala)).toBe(esperado);
  });

  it.each(['', '-1', '1.234', 'abc', '1,2,3'])('aUnidades(«%s», 2) no es un monto', (texto) => {
    expect(aUnidades(texto, ESCALA_MONTO)).toBeNull();
  });

  it('recortarDecimales, formatoCantidad y formatoPorcentaje quitan los ceros finales', () => {
    expect(recortarDecimales('22.0000', 2)).toBe('22.00');
    expect(recortarDecimales('0.2550', 2)).toBe('0.255');
    expect(formatoCantidad('8.0000')).toBe('8');
    expect(formatoCantidad('2.5000')).toBe('2,5');
    expect(formatoPorcentaje('0.1800')).toBe('18');
    expect(formatoPorcentaje('0.1050')).toBe('10,5');
  });

  it('deUnidades completa con ceros: 5192n → 51.92 y 7n → 0.07', () => {
    expect(deUnidades(5192n, ESCALA_MONTO)).toBe('51.92');
    expect(deUnidades(7n, ESCALA_MONTO)).toBe('0.07');
  });

  it('multiplicarRedondeando redondea mitad hacia arriba, como el back: 44.00 × 0.18 = 7.92 y 0.25 × 0.1800 = 0.045 → 0.05', () => {
    expect(multiplicarRedondeando(4400n, ESCALA_MONTO, 1800n, ESCALA_UNITARIO, ESCALA_MONTO)).toBe(792n);
    expect(multiplicarRedondeando(25n, ESCALA_MONTO, 1800n, ESCALA_UNITARIO, ESCALA_MONTO)).toBe(5n);
    expect(multiplicarRedondeando(24n, ESCALA_MONTO, 1800n, ESCALA_UNITARIO, ESCALA_MONTO)).toBe(4n);
  });
});
