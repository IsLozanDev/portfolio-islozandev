export const ZONA_PERU = 'America/Lima';
const LOCALE_PERU = 'es-PE';
const FORMATO_FECHA_CORTA = new Intl.DateTimeFormat(LOCALE_PERU, { timeZone: ZONA_PERU, day: '2-digit', month: '2-digit', year: '2-digit' });
const FORMATO_FECHA_HORA_CORTA = new Intl.DateTimeFormat(LOCALE_PERU, {
  timeZone: ZONA_PERU,
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const FORMATO_DIA_LIMA = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_PERU, year: 'numeric', month: '2-digit', day: '2-digit' });
const FORMATO_HORA = new Intl.DateTimeFormat(LOCALE_PERU, { timeZone: ZONA_PERU, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DIGITOS_ANIO_CORTO = 2;

/** `YYYY-MM-DD` del día en Lima, sin importar la zona del navegador. */
export function diaEnLima(instante: Date): string {
  return FORMATO_DIA_LIMA.format(instante);
}

/** Fecha de calendario `YYYY-MM-DD` como `dd/mm/aa`, sin pasar por `Date`: medianoche UTC sería el día anterior en Lima. */
export function formatoDiaCalendario(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-');
  return `${dia}/${mes}/${anio.slice(-DIGITOS_ANIO_CORTO)}`;
}

/** `YYYY-MM-DD` como medianoche local: el selector de fechas trabaja en la zona del navegador. */
export function fechaDeDia(dia: string): Date {
  const [anio, mes, numeroDia] = dia.split('-').map(Number);
  return new Date(anio, mes - 1, numeroDia);
}

/** La fecha local que eligió el selector como `YYYY-MM-DD`. */
export function diaDeFecha(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** Instante ISO como `hh:mm` en Lima. */
export function formatoHora(instanteIso: string): string {
  return FORMATO_HORA.format(new Date(instanteIso));
}

/** Instante ISO de la API como `dd/mm/aa` en Lima, como en el canvas. */
export function formatoFechaCorta(instanteIso: string): string {
  return FORMATO_FECHA_CORTA.format(new Date(instanteIso));
}

/** Instante ISO como `dd/mm/aa, hh:mm` en Lima. */
export function formatoFechaHoraCorta(instanteIso: string): string {
  return FORMATO_FECHA_HORA_CORTA.format(new Date(instanteIso));
}
