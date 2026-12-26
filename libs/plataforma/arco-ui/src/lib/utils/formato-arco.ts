import { SIN_DATO } from '../models/mensajes-arco';

export const ZONA_PERU = 'America/Lima';
const FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-PE', { timeZone: ZONA_PERU, dateStyle: 'short', timeStyle: 'short' });
const FORMATO_PORCENTAJE = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const PATRON_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Fecha de día `YYYY-MM-DD` como `DD/MM/YYYY`, sin pasar por zonas horarias; sin fecha, una raya. */
export function formatearDia(dia: string | null): string {
  const partes = dia ? PATRON_DIA.exec(dia) : null;
  if (!partes) return dia ?? SIN_DATO;
  const [, anio, mes, diaDelMes] = partes;
  return `${diaDelMes}/${mes}/${anio}`;
}

/** Fecha y hora de Perú, p. ej. `13/10/26, 10:00`; sin fecha, una raya. */
export function formatearFechaHora(instante: Date | null): string {
  return instante ? FORMATO_FECHA_HORA.format(instante) : SIN_DATO;
}

/** Porcentaje de dos decimales como `66.67 %`; sin valor, una raya. */
export function formatearPorcentaje(porcentaje: number | null): string {
  return porcentaje === null ? SIN_DATO : `${FORMATO_PORCENTAJE.format(porcentaje)} %`;
}
