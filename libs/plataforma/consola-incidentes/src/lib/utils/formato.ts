import { SIN_DATO } from '../models/mensajes-incidentes';

const FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });

/** Fecha y hora de Perú, p. ej. `10/10/26, 09:00`; sin fecha, una raya. */
export function formatearFechaHora(instante: Date | null): string {
  return instante ? FORMATO_FECHA_HORA.format(instante) : SIN_DATO;
}
