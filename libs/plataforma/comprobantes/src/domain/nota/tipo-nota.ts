import { TipoNotaNoSoportadoError } from '../errores.js';
import type { TipoNotaComprobante } from '../comprobante/tipo-comprobante.js';

/** Cat. 09 que este spec emite: anulación, corrección, descuentos, devoluciones y disminución en el valor. */
export const TIPOS_NOTA_CREDITO_SOPORTADOS = ['01', '02', '03', '04', '05', '06', '07', '09'] as const;
/** Cat. 10: intereses por mora, aumento en el valor y penalidades. */
export const TIPOS_NOTA_DEBITO_SOPORTADOS = ['01', '02', '03'] as const;
/** Anulación, anulación por error en el RUC y devolución total: copian las líneas del origen. */
export const TIPOS_NC_TOTALES = ['01', '02', '06'] as const;
/** Corrección por error en la descripción: monto 0. */
export const TIPO_NC_CORRECCION = '03';

export type FormaNota = 'TOTAL' | 'CORRECCION' | 'PARCIAL' | 'DEBITO';

/** El catálogo de TR-CAT donde se valida el tipo de nota. */
export const CATALOGO_TIPO_NOTA: Readonly<Record<TipoNotaComprobante, string>> = {
  NOTA_CREDITO: 'TIPO_NOTA_CREDITO',
  NOTA_DEBITO: 'TIPO_NOTA_DEBITO',
};

/** Como lo nombra el mensaje al usuario. */
export const NOMBRE_NOTA: Readonly<Record<TipoNotaComprobante, string>> = {
  NOTA_CREDITO: 'nota de crédito',
  NOTA_DEBITO: 'nota de débito',
};

/** Descripción de los tipos soportados, como la del cat. 09 y 10 de SUNAT: la imprime la representación. */
export const DESCRIPCION_TIPO_NOTA: Readonly<Record<TipoNotaComprobante, Readonly<Record<string, string>>>> = {
  NOTA_CREDITO: {
    '01': 'Anulación de la operación',
    '02': 'Anulación por error en el RUC',
    '03': 'Corrección por error en la descripción',
    '04': 'Descuento global',
    '05': 'Descuento por ítem',
    '06': 'Devolución total',
    '07': 'Devolución por ítem',
    '09': 'Disminución en el valor',
  },
  NOTA_DEBITO: {
    '01': 'Intereses por mora',
    '02': 'Aumento en el valor',
    '03': 'Penalidades / otros conceptos',
  },
};

const SOPORTADOS: Readonly<Record<TipoNotaComprobante, readonly string[]>> = {
  NOTA_CREDITO: TIPOS_NOTA_CREDITO_SOPORTADOS,
  NOTA_DEBITO: TIPOS_NOTA_DEBITO_SOPORTADOS,
};

/** TipoNotaNoSoportadoError si el tipo no está entre los que este spec emite. */
export function formaDeNota(tipo: TipoNotaComprobante, tipoNota: string): FormaNota {
  if (!SOPORTADOS[tipo].includes(tipoNota)) throw new TipoNotaNoSoportadoError(tipoNota);
  if (tipo === 'NOTA_DEBITO') return 'DEBITO';
  if ((TIPOS_NC_TOTALES as readonly string[]).includes(tipoNota)) return 'TOTAL';
  return tipoNota === TIPO_NC_CORRECCION ? 'CORRECCION' : 'PARCIAL';
}
