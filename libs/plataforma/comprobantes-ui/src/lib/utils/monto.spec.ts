import { formatoMonto } from './monto';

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
