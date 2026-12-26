import { MILISEGUNDOS_POR_HORA } from '../models/plazo-incidente';

/** Perú no cambia de hora en el año: UTC−5 fijo. */
const DESFASE_LIMA_HORAS = -5;
const DESFASE_LIMA_ISO = '-05:00';
const LARGO_DOS_DIGITOS = 2;
const RELLENO = '0';

const dosDigitos = (valor: number): string => String(valor).padStart(LARGO_DOS_DIGITOS, RELLENO);

/**
 * El instante de una fecha del datepicker (medianoche local con el día elegido) y una hora `HH:mm`, ambas de Perú.
 * Null si falta alguna.
 */
export function instanteEnLima(fecha: Date | null, hora: string): Date | null {
  if (!fecha || !hora) return null;
  const dia = `${fecha.getFullYear()}-${dosDigitos(fecha.getMonth() + 1)}-${dosDigitos(fecha.getDate())}`;
  return new Date(`${dia}T${hora}:00${DESFASE_LIMA_ISO}`);
}

/** La fecha (para el datepicker) y la hora `HH:mm` de un instante en Perú, para prellenar un formulario. */
export function fechaYHoraEnLima(instante: Date): { fecha: Date; hora: string } {
  const enLima = new Date(instante.getTime() + DESFASE_LIMA_HORAS * MILISEGUNDOS_POR_HORA);
  return {
    fecha: new Date(enLima.getUTCFullYear(), enLima.getUTCMonth(), enLima.getUTCDate()),
    hora: `${dosDigitos(enLima.getUTCHours())}:${dosDigitos(enLima.getUTCMinutes())}`,
  };
}
