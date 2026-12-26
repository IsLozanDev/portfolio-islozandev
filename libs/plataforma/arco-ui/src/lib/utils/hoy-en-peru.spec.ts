import { hoyEnPeru } from './hoy-en-peru';

describe('hoyEnPeru (spec 67)', () => {
  it('a las 23:30 de Lima sigue siendo el mismo día aunque en UTC ya sea el siguiente', () => {
    expect(hoyEnPeru(new Date('2026-10-13T04:30:00Z'))).toBe('2026-10-12');
    expect(hoyEnPeru(new Date('2026-10-13T05:00:00Z'))).toBe('2026-10-13');
  });
});
