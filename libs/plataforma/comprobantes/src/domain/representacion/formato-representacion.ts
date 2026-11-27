import { FormatoRepresentacionInvalidoError } from '../errores.js';

/** Los mismos que el CHECK de fe.representacion.formato. */
export const FORMATOS_REPRESENTACION = ['A4', 'TICKET80'] as const;
export type FormatoRepresentacion = (typeof FORMATOS_REPRESENTACION)[number];

export function exigirFormatoRepresentacion(valor: string): FormatoRepresentacion {
  const formato = FORMATOS_REPRESENTACION.find((candidato) => candidato === valor);
  if (!formato) throw new FormatoRepresentacionInvalidoError();
  return formato;
}
