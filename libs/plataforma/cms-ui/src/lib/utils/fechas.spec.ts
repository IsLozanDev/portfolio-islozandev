import { formatoFechaHoraCorta, plazoVerificacionHasta } from './fechas';

describe('fechas del dominio propio', () => {
  it('el plazo vence 72 h después de verificacion_desde', () => {
    expect(plazoVerificacionHasta('2026-12-05T15:00:00.000Z')).toBe('2026-12-08T15:00:00.000Z');
  });

  it('se muestra en hora de Lima', () => {
    expect(formatoFechaHoraCorta('2026-12-05T15:00:00.000Z')).toBe('05/12/26, 10:00');
  });
});
