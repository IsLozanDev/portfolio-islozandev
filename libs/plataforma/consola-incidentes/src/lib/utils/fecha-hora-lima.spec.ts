import { fechaYHoraEnLima, instanteEnLima } from './fecha-hora-lima';

describe('fecha y hora de Perú', () => {
  it('arma el instante en UTC−5 y lo separa de vuelta', () => {
    const instante = instanteEnLima(new Date(2026, 9, 10), '21:30');
    expect(instante?.toISOString()).toBe('2026-10-11T02:30:00.000Z');

    const { fecha, hora } = fechaYHoraEnLima(new Date('2026-10-11T02:30:00Z'));
    expect([fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), hora]).toEqual([2026, 9, 10, '21:30']);
  });

  it('sin fecha o sin hora no hay instante', () => {
    expect(instanteEnLima(null, '09:00')).toBeNull();
    expect(instanteEnLima(new Date(2026, 9, 10), '')).toBeNull();
  });
});
