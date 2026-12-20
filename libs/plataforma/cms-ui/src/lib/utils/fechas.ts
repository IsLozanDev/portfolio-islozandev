const ZONA_PERU = 'America/Lima';
const LOCALE_PERU = 'es-PE';
const MILISEGUNDOS_POR_HORA = 60 * 60 * 1000;
/** Como `PLAZO_VERIFICACION_DNS_MS` del back: sin los registros en ese plazo, el dominio pasa a `ERROR`. */
export const HORAS_VERIFICACION_DNS = 72;

const FORMATO_FECHA_HORA_CORTA = new Intl.DateTimeFormat(LOCALE_PERU, {
  timeZone: ZONA_PERU,
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Instante ISO de la API como `dd/mm/aa, hh:mm` en Lima. */
export function formatoFechaHoraCorta(instanteIso: string): string {
  return FORMATO_FECHA_HORA_CORTA.format(new Date(instanteIso));
}

/** «Plazo hasta»: `verificacion_desde` + 72 h, como instante ISO. */
export function plazoVerificacionHasta(verificacionDesde: string): string {
  return new Date(new Date(verificacionDesde).getTime() + HORAS_VERIFICACION_DNS * MILISEGUNDOS_POR_HORA).toISOString();
}

const FORMATO_FECHA_CORTA = new Intl.DateTimeFormat(LOCALE_PERU, { timeZone: ZONA_PERU, day: '2-digit', month: 'short', year: 'numeric' });

/** Instante ISO de la API como «12 dic. 2026» en Lima. */
export function formatoFechaCorta(instanteIso: string): string {
  return FORMATO_FECHA_CORTA.format(new Date(instanteIso));
}
