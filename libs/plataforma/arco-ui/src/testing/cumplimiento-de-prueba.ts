import type { CumplimientoArcoDto, CumplimientoMensualArcoDto } from '../lib/models/cumplimiento-arco';

const MESES_DEL_ANIO = 12;

export const ANIO_DE_PRUEBA = 2026;

function mesVacio(mes: number): CumplimientoMensualArcoDto {
  return { mes, total: 0, en_plazo: 0, fuera_de_plazo: 0, en_curso: 0, porcentaje_en_plazo: null };
}

/** Respuesta de `GET /v1/aud/arco/cumplimiento` (spec 65): los doce meses, con los que se indiquen reemplazados. */
export function cumplimientoDePrueba(meses: CumplimientoMensualArcoDto[] = [], anio = ANIO_DE_PRUEBA): CumplimientoArcoDto {
  return {
    anio,
    meses: Array.from({ length: MESES_DEL_ANIO }, (_, indice) => meses.find((mes) => mes.mes === indice + 1) ?? mesVacio(indice + 1)),
  };
}

/** Octubre y noviembre como en `test/arco-atencion.casos-de-uso.spec.ts` del back, más diciembre con dos de tres en plazo. */
export const MESES_CON_SOLICITUDES: CumplimientoMensualArcoDto[] = [
  { mes: 10, total: 2, en_plazo: 1, fuera_de_plazo: 1, en_curso: 0, porcentaje_en_plazo: 50 },
  { mes: 11, total: 1, en_plazo: 0, fuera_de_plazo: 0, en_curso: 1, porcentaje_en_plazo: null },
  { mes: 12, total: 3, en_plazo: 2, fuera_de_plazo: 1, en_curso: 0, porcentaje_en_plazo: 66.67 },
];
