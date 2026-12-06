const MILISEGUNDOS_POR_HORA = 60 * 60 * 1000;
const HORAS_VERIFICACION_DNS = 72;

/** Desde `verificacion_desde`: sin los registros DNS en ese plazo, el dominio propio pasa a `ERROR`. */
export const PLAZO_VERIFICACION_DNS_MS = HORAS_VERIFICACION_DNS * MILISEGUNDOS_POR_HORA;
