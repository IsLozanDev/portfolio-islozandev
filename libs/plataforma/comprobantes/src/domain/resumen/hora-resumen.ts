import { fechaCalendarioDe, type FechaCalendario } from '@vitrina/plataforma/org';
import { horaEnLima } from '../hora-lima.js';

/** `plat.fe.resumen_hora` por defecto: el resumen del día sale a las 23:00 de Lima. */
export const HORA_RESUMEN_POR_DEFECTO = '23:00';
const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const LARGO_HORA_MINUTO = 5;

export function esHoraValida(hora: string): boolean {
  return FORMATO_HORA.test(hora);
}

/** ¿Ya pasó hoy, en Lima, la hora `HH:mm` configurada? Una hora mal escrita cae en la de por defecto. */
export function yaPasoLaHora(horaConfigurada: string, ahora: Date): boolean {
  const hora = esHoraValida(horaConfigurada) ? horaConfigurada : HORA_RESUMEN_POR_DEFECTO;
  return horaEnLima(ahora).slice(0, LARGO_HORA_MINUTO) >= hora;
}

/** La fecha de Lima del instante: la del identificador RC o RA. */
export function fechaEnLima(ahora: Date): FechaCalendario {
  return fechaCalendarioDe(ahora);
}
