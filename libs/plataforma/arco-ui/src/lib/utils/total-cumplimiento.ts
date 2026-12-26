import type { ConteoCumplimientoArco, CumplimientoMensualArco } from '../models/cumplimiento-arco';

const PORCENTAJE_TOTAL = 100;
const FACTOR_DOS_DECIMALES = 100;

/** La misma regla del back (`domain/arco/cumplimiento-arco.ts`, spec 65): en plazo sobre las que ya tienen resultado. */
export function porcentajeEnPlazo(enPlazo: number, fueraDePlazo: number): number | null {
  const conResultado = enPlazo + fueraDePlazo;
  if (conResultado === 0) return null;
  return Math.round((enPlazo * PORCENTAJE_TOTAL * FACTOR_DOS_DECIMALES) / conResultado) / FACTOR_DOS_DECIMALES;
}

/** La API no trae el total del año: se suman los meses y el porcentaje se recalcula, no se promedia. */
export function totalAnual(meses: readonly CumplimientoMensualArco[]): ConteoCumplimientoArco {
  const sumas = meses.reduce(
    (acumulado, mes) => ({
      total: acumulado.total + mes.total,
      enPlazo: acumulado.enPlazo + mes.enPlazo,
      fueraDePlazo: acumulado.fueraDePlazo + mes.fueraDePlazo,
      enCurso: acumulado.enCurso + mes.enCurso,
    }),
    { total: 0, enPlazo: 0, fueraDePlazo: 0, enCurso: 0 },
  );
  return { ...sumas, porcentajeEnPlazo: porcentajeEnPlazo(sumas.enPlazo, sumas.fueraDePlazo) };
}
