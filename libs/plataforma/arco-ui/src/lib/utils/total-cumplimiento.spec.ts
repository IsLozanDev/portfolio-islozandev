import { aCumplimientoArco } from '../models/cumplimiento-arco';
import { cumplimientoDePrueba, MESES_CON_SOLICITUDES } from '../../testing/cumplimiento-de-prueba';
import { porcentajeEnPlazo, totalAnual } from './total-cumplimiento';

describe('porcentajeEnPlazo (spec 67b, regla del spec 65)', () => {
  it('null si ninguna tiene resultado; en curso no cuenta', () => {
    expect(porcentajeEnPlazo(0, 0)).toBeNull();
  });

  it('en plazo sobre en plazo más fuera de plazo, redondeado a dos decimales', () => {
    expect(porcentajeEnPlazo(1, 1)).toBe(50);
    expect(porcentajeEnPlazo(2, 1)).toBe(66.67);
    expect(porcentajeEnPlazo(1, 2)).toBe(33.33);
    expect(porcentajeEnPlazo(3, 0)).toBe(100);
    expect(porcentajeEnPlazo(0, 4)).toBe(0);
  });
});

describe('totalAnual (spec 67b)', () => {
  it('suma cada columna de los doce meses y recalcula el porcentaje, sin promediar los meses', () => {
    const { meses } = aCumplimientoArco(cumplimientoDePrueba(MESES_CON_SOLICITUDES));
    expect(totalAnual(meses)).toEqual({ total: 6, enPlazo: 3, fueraDePlazo: 2, enCurso: 1, porcentajeEnPlazo: 60 });
  });

  it('un año sin solicitudes da ceros y porcentaje null', () => {
    const { meses } = aCumplimientoArco(cumplimientoDePrueba());
    expect(totalAnual(meses)).toEqual({ total: 0, enPlazo: 0, fueraDePlazo: 0, enCurso: 0, porcentajeEnPlazo: null });
  });

  it('con solicitudes solo en curso el porcentaje sigue en null', () => {
    const { meses } = aCumplimientoArco(cumplimientoDePrueba([MESES_CON_SOLICITUDES[1]]));
    expect(totalAnual(meses)).toEqual({ total: 1, enPlazo: 0, fueraDePlazo: 0, enCurso: 1, porcentajeEnPlazo: null });
  });
});
