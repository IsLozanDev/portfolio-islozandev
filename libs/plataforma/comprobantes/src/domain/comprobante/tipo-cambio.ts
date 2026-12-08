import { DatosComprobanteInvalidosError, TipoCambioInvalidoError } from '../errores.js';
import { Decimal } from './dinero.js';
import type { Moneda } from './tipo-comprobante.js';

/** numeric(10,3) de fe.comprobante.tipo_cambio: el Anexo 3 del RVIE lo pide con tres decimales. */
export const ESCALA_TIPO_CAMBIO = 3;
/** Siete enteros y tres decimales: lo que cabe en numeric(10,3). */
export const FORMATO_TIPO_CAMBIO = /^\d{1,7}(\.\d{1,3})?$/;
export const MONEDA_NACIONAL: Moneda = 'PEN';
const COLUMNA_TIPO_CAMBIO = 'tipo_cambio';

/** DatosComprobanteInvalidosError (400) si el texto no cabe en numeric(10,3). */
export function tipoCambioDesdeTexto(texto: string, campo: string): Decimal {
  if (!FORMATO_TIPO_CAMBIO.test(texto)) throw new DatosComprobanteInvalidosError(`${campo}: «${texto}» no es un tipo de cambio con hasta 3 decimales`);
  return Decimal.desdeTexto(texto, ESCALA_TIPO_CAMBIO, campo);
}

/** El de fe.comprobante.tipo_cambio, ya validado al emitir; null si no se guardó. */
export function tipoCambioGuardado(texto: string | null): Decimal | null {
  return texto === null ? null : Decimal.desdeTexto(texto, ESCALA_TIPO_CAMBIO, COLUMNA_TIPO_CAMBIO);
}

/** Factura o boleta (spec 119): en USD es obligatorio y mayor que cero; en PEN no se acepta. */
export function exigirTipoCambio(moneda: Moneda, tipoCambio: Decimal | null): Decimal | null {
  if (moneda === MONEDA_NACIONAL) {
    if (tipoCambio !== null) throw new TipoCambioInvalidoError('El tipo de cambio solo se envía en comprobantes en moneda extranjera');
    return null;
  }
  if (tipoCambio === null) throw new TipoCambioInvalidoError(`El comprobante en ${moneda} exige el tipo de cambio`);
  if (tipoCambio.esCero()) throw new TipoCambioInvalidoError('El tipo de cambio debe ser mayor que cero');
  return tipoCambio;
}

/**
 * Nota (spec 119): si no lo recibe, hereda el del origen, que puede faltar en un USD emitido antes de este spec. Si lo
 * recibe, se valida como en la emisión.
 */
export function tipoCambioDeNota(moneda: Moneda, enviado: Decimal | null, delOrigen: Decimal | null): Decimal | null {
  if (enviado === null) return delOrigen;
  return exigirTipoCambio(moneda, enviado);
}
