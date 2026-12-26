import { anioActualEnPeru, hoyEnPeru } from './hoy-en-peru';

describe('hoyEnPeru (spec 67)', () => {
  it('a las 23:30 de Lima sigue siendo el mismo día aunque en UTC ya sea el siguiente', () => {
    expect(hoyEnPeru(new Date('2026-10-13T04:30:00Z'))).toBe('2026-10-12');
    expect(hoyEnPeru(new Date('2026-10-13T05:00:00Z'))).toBe('2026-10-13');
  });
});

describe('anioActualEnPeru (spec 67b)', () => {
  it('a las 23:30 del 31 de diciembre en Lima sigue siendo el mismo año', () => {
    expect(anioActualEnPeru(new Date('2027-01-01T04:30:00Z'))).toBe(2026);
    expect(anioActualEnPeru(new Date('2027-01-01T05:00:00Z'))).toBe(2027);
  });
});
