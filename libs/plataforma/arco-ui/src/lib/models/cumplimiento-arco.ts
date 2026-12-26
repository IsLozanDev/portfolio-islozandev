/** Un mes de `GET /v1/aud/arco/cumplimiento` (spec 65), por mes de recepción. */
export interface CumplimientoMensualArcoDto {
  mes: number;
  total: number;
  en_plazo: number;
  fuera_de_plazo: number;
  en_curso: number;
  porcentaje_en_plazo: number | null;
}

/** Siempre los doce meses, con ceros en los que no recibieron solicitudes. */
export interface CumplimientoArcoDto {
  anio: number;
  meses: CumplimientoMensualArcoDto[];
}

export interface ConteoCumplimientoArco {
  total: number;
  enPlazo: number;
  /** Respondidas después del vencimiento, más las abiertas con el plazo ya pasado. */
  fueraDePlazo: number;
  enCurso: number;
  /** Dos decimales; null si ninguna tiene resultado todavía. */
  porcentajeEnPlazo: number | null;
}

export interface CumplimientoMensualArco extends ConteoCumplimientoArco {
  /** 1 a 12. */
  mes: number;
}

export interface CumplimientoArco {
  anio: number;
  meses: CumplimientoMensualArco[];
}

export function aCumplimientoArco(dto: CumplimientoArcoDto): CumplimientoArco {
  return {
    anio: dto.anio,
    meses: dto.meses.map((mes) => ({
      mes: mes.mes,
      total: mes.total,
      enPlazo: mes.en_plazo,
      fueraDePlazo: mes.fuera_de_plazo,
      enCurso: mes.en_curso,
      porcentajeEnPlazo: mes.porcentaje_en_plazo,
    })),
  };
}
