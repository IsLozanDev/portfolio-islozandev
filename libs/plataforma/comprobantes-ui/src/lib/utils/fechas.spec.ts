import { diaDeFecha, diaEnLima, fechaDeDia, formatoDiaCalendario, formatoFechaCorta, formatoFechaHoraCorta, formatoHora } from './fechas';

describe('fechas', () => {
  it('formatoFechaCorta da dd/mm/aa en hora de Lima', () => {
    expect(formatoFechaCorta('2026-12-13T15:00:00.000Z')).toBe('13/12/26');
    // 02:00 UTC del 14 aún es el 13 en Lima (UTC−5).
    expect(formatoFechaCorta('2026-12-14T02:00:00.000Z')).toBe('13/12/26');
  });

  it('formatoFechaHoraCorta da dd/mm/aa, hh:mm en hora de Lima', () => {
    expect(formatoFechaHoraCorta('2026-11-25T15:43:00.000Z')).toBe('25/11/26, 10:43');
  });

  it('diaEnLima da YYYY-MM-DD del día en Lima', () => {
    expect(diaEnLima(new Date('2026-12-14T02:00:00.000Z'))).toBe('2026-12-13');
  });

  it('formatoDiaCalendario no corre la fecha de emisión un día', () => {
    expect(formatoDiaCalendario('2026-12-03')).toBe('03/12/26');
  });

  it('fechaDeDia y diaDeFecha van y vuelven en la zona del navegador', () => {
    expect(fechaDeDia('2026-12-03')).toEqual(new Date(2026, 11, 3));
    expect(diaDeFecha(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('formatoHora da hh:mm en hora de Lima', () => {
    expect(formatoHora('2026-12-03T15:45:00.000Z')).toBe('10:45');
  });
});
