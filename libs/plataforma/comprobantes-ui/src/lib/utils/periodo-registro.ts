import { NOMBRES_MES } from '../models/mensajes-registro-ventas';
import { diaEnLima } from './fechas';

const LARGO_PERIODO = 'AAAA-MM'.length;
const MESES_DEL_ANIO = 12;
const ANIOS_ANTERIORES_ELEGIBLES = 2;

export interface PartesPeriodo {
  anio: number;
  /** 1 a 12. */
  mes: number;
}

/** `AAAA-MM` del mes en curso en Lima. */
export function periodoEnCurso(hoy: Date): string {
  return diaEnLima(hoy).slice(0, LARGO_PERIODO);
}

export function armarPeriodo({ anio, mes }: PartesPeriodo): string {
  return `${anio}-${String(mes).padStart(2, '0')}`;
}

export function partesDePeriodo(periodo: string): PartesPeriodo {
  const [anio, mes] = periodo.split('-').map(Number);
  return { anio, mes };
}

/** El mes anterior en hora de Perú: el registro se presenta el mes siguiente. */
export function periodoPorDefecto(hoy: Date): string {
  const { anio, mes } = partesDePeriodo(periodoEnCurso(hoy));
  return mes === 1 ? armarPeriodo({ anio: anio - 1, mes: MESES_DEL_ANIO }) : armarPeriodo({ anio, mes: mes - 1 });
}

/** Hasta el mes en curso en Lima; nada futuro. `AAAA-MM` se compara como texto. */
export function esPeriodoPermitido(periodo: string, hoy: Date): boolean {
  return periodo <= periodoEnCurso(hoy);
}

/** El año en curso en Lima y los dos anteriores, de menor a mayor. */
export function aniosElegibles(hoy: Date): number[] {
  const { anio } = partesDePeriodo(periodoEnCurso(hoy));
  return Array.from({ length: ANIOS_ANTERIORES_ELEGIBLES + 1 }, (_, indice) => anio - ANIOS_ANTERIORES_ELEGIBLES + indice);
}

/** `2026-11` → `noviembre de 2026`. */
export function aTextoPeriodo(periodo: string): string {
  const { anio, mes } = partesDePeriodo(periodo);
  return `${NOMBRES_MES[mes - 1].toLowerCase()} de ${anio}`;
}

/** Día 0 del mes siguiente es el último del mes; en UTC para no depender de la zona del navegador. */
export function ultimoDiaDelPeriodo(periodo: string): number {
  const { anio, mes } = partesDePeriodo(periodo);
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}
