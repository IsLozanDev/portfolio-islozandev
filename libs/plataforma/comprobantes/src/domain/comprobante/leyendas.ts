import { LeyendaNoCorrespondeError } from '../errores.js';
import type { LineaCalculada } from './linea-comprobante.js';

/** Cat. 52: las leyendas de la Amazonía (Ley 27037) que puede pedir quien emite; la 1000 la pone FE. */
export const CODIGOS_LEYENDA = ['2001', '2002'] as const;
export type CodigoLeyenda = (typeof CODIGOS_LEYENDA)[number];

export const TEXTO_LEYENDA: Readonly<Record<CodigoLeyenda, string>> = {
  '2001': 'BIENES TRANSFERIDOS EN LA AMAZONÍA REGIÓN SELVA PARA SER CONSUMIDOS EN LA MISMA',
  '2002': 'SERVICIOS PRESTADOS EN LA AMAZONÍA REGIÓN SELVA PARA SER CONSUMIDOS EN LA MISMA',
};

function hayLineaExonerada(lineas: readonly LineaCalculada[]): boolean {
  return lineas.some((linea) => linea.grupo === 'EXONERADO');
}

/** SP-16: una leyenda de la Amazonía exige al menos una línea exonerada. */
export function exigirLeyendas(leyendas: readonly CodigoLeyenda[], lineas: readonly LineaCalculada[]): void {
  if (leyendas.length > 0 && !hayLineaExonerada(lineas)) throw new LeyendaNoCorrespondeError();
}

/** SP-16: la nota copia las del origen si alguna de sus líneas es exonerada. */
export function leyendasDeNota(delOrigen: readonly CodigoLeyenda[], lineas: readonly LineaCalculada[]): CodigoLeyenda[] {
  return hayLineaExonerada(lineas) ? [...delOrigen] : [];
}
