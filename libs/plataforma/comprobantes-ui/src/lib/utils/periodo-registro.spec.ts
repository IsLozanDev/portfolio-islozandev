import { aniosElegibles, armarPeriodo, aTextoPeriodo, esPeriodoPermitido, partesDePeriodo, periodoPorDefecto, ultimoDiaDelPeriodo } from './periodo-registro';

const SIETE_DE_DICIEMBRE = new Date('2026-12-07T15:00:00.000Z');

describe('periodo-registro', () => {
  it('periodoPorDefecto da el mes anterior', () => {
    expect(periodoPorDefecto(SIETE_DE_DICIEMBRE)).toBe('2026-11');
  });

  it('periodoPorDefecto en enero da diciembre del año anterior', () => {
    expect(periodoPorDefecto(new Date('2027-01-15T15:00:00.000Z'))).toBe('2026-12');
  });

  it('periodoPorDefecto usa la hora de Perú: las 02:00 UTC del 1 de enero aún son 31 de diciembre en Lima', () => {
    expect(periodoPorDefecto(new Date('2027-01-01T02:00:00.000Z'))).toBe('2026-11');
  });

  it('esPeriodoPermitido acepta el mes en curso y los pasados, no los futuros', () => {
    expect(esPeriodoPermitido('2026-12', SIETE_DE_DICIEMBRE)).toBe(true);
    expect(esPeriodoPermitido('2024-01', SIETE_DE_DICIEMBRE)).toBe(true);
    expect(esPeriodoPermitido('2027-01', SIETE_DE_DICIEMBRE)).toBe(false);
  });

  it('aniosElegibles da el año en curso y los dos anteriores', () => {
    expect(aniosElegibles(SIETE_DE_DICIEMBRE)).toEqual([2024, 2025, 2026]);
  });

  it('armarPeriodo y partesDePeriodo van y vuelven con el mes en dos dígitos', () => {
    expect(armarPeriodo({ anio: 2026, mes: 3 })).toBe('2026-03');
    expect(partesDePeriodo('2026-03')).toEqual({ anio: 2026, mes: 3 });
  });

  it('aTextoPeriodo escribe el mes como en Perú', () => {
    expect(aTextoPeriodo('2026-09')).toBe('setiembre de 2026');
  });

  it('ultimoDiaDelPeriodo conoce los meses cortos y los bisiestos', () => {
    expect(ultimoDiaDelPeriodo('2026-11')).toBe(30);
    expect(ultimoDiaDelPeriodo('2026-02')).toBe(28);
    expect(ultimoDiaDelPeriodo('2028-02')).toBe(29);
  });
});
