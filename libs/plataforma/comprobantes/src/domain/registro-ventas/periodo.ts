import { PeriodoInvalidoError } from '../errores.js';

/** El mes del registro de ventas (TR-RF-064), con sus días extremos `YYYY-MM-DD`, ambos incluidos. */
export interface Periodo {
  /** `AAAA-MM`, como lo pide la API. */
  texto: string;
  /** `AAAAMM`, como lo pide SUNAT (campo 3 del RVIE y nombre del archivo). */
  sunat: string;
  primerDia: string;
  ultimoDia: string;
}

const FORMATO_PERIODO = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DIA_CERO_DEL_MES_SIGUIENTE = 0;
const LARGO_FECHA = 10;

/** PeriodoInvalidoError (422) si no es `AAAA-MM` con un mes de 01 a 12. */
export function validarPeriodo(texto: string): Periodo {
  const partes = FORMATO_PERIODO.exec(texto);
  if (!partes) throw new PeriodoInvalidoError();
  const [, anio, mes] = partes;
  const ultimoDia = new Date(Date.UTC(Number(anio), Number(mes), DIA_CERO_DEL_MES_SIGUIENTE)).toISOString().slice(0, LARGO_FECHA);
  return { texto, sunat: `${anio}${mes}`, primerDia: `${texto}-01`, ultimoDia };
}

/** ¿La fecha `YYYY-MM-DD` cae antes del primer día del periodo? */
export function esAnteriorAlPeriodo(fecha: string, periodo: Periodo): boolean {
  return fecha < periodo.primerDia;
}
