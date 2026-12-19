const MESES_DEL_ANIO = 12;
const PORCENTAJE_TOTAL = 100;
const FACTOR_DOS_DECIMALES = 100;

/** Las dos son fechas `YYYY-MM-DD` en hora de Perú: responder el último día del plazo es en plazo. */
export function enPlazo(respondidaEn: string, venceEn: string): boolean {
  return respondidaEn <= venceEn;
}

/** Solicitudes recibidas en un mes, según cómo va su plazo (TR-RNF-116). */
export interface ConteoMensualArco {
  /** 1 a 12. */
  mes: number;
  total: number;
  enPlazo: number;
  /** Respondidas después del vencimiento, más las abiertas con el plazo ya pasado. */
  fueraDePlazo: number;
  /** Abiertas con el plazo todavía corriendo. */
  enCurso: number;
}

export interface CumplimientoMensualArco extends ConteoMensualArco {
  /** En plazo sobre las que ya tienen resultado, con dos decimales; null si ninguna lo tiene todavía. */
  porcentajeEnPlazo: number | null;
}

export function porcentajeEnPlazo(respondidasEnPlazo: number, fueraDePlazo: number): number | null {
  const conResultado = respondidasEnPlazo + fueraDePlazo;
  if (conResultado === 0) return null;
  return Math.round((respondidasEnPlazo * PORCENTAJE_TOTAL * FACTOR_DOS_DECIMALES) / conResultado) / FACTOR_DOS_DECIMALES;
}

/** Los doce meses del año, con ceros en los que no recibieron solicitudes. */
export function cumplimientoAnual(conteos: readonly ConteoMensualArco[]): CumplimientoMensualArco[] {
  return Array.from({ length: MESES_DEL_ANIO }, (_, indice) => {
    const mes = indice + 1;
    const conteo = conteos.find((candidato) => candidato.mes === mes) ?? { mes, total: 0, enPlazo: 0, fueraDePlazo: 0, enCurso: 0 };
    return { ...conteo, porcentajeEnPlazo: porcentajeEnPlazo(conteo.enPlazo, conteo.fueraDePlazo) };
  });
}
