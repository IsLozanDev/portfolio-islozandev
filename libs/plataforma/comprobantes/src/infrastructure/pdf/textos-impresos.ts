import type { AdquirenteImpreso, EmisorImpreso, NotaImpresa, RepresentacionImpresa } from '../../domain/representacion/representacion-impresa.js';

const PUNTOS_POR_PULGADA = 72;
const MILIMETROS_POR_PULGADA = 25.4;
export const PUNTOS_POR_MILIMETRO = PUNTOS_POR_PULGADA / MILIMETROS_POR_PULGADA;

export function milimetros(cantidad: number): number {
  return cantidad * PUNTOS_POR_MILIMETRO;
}

const PREFIJO_TELEFONO = 'Tel. ';
const PREFIJO_HASH = 'Hash: ';

/** Domicilio, teléfono, correo y web: solo los que existen, sin línea vacía. */
export function lineasDeContacto(emisor: EmisorImpreso): string[] {
  const telefono = emisor.telefono === null ? null : `${PREFIJO_TELEFONO}${emisor.telefono}`;
  return [emisor.domicilioFiscal, telefono, emisor.correo, emisor.sitioWeb].filter((linea): linea is string => linea !== null);
}

export function lineasDeAdquirente(adquirente: AdquirenteImpreso): string[] {
  return adquirente.documento === null ? [adquirente.nombre] : [adquirente.nombre, adquirente.documento];
}

export function lineasDeOperacion(representacion: RepresentacionImpresa): string[] {
  return [
    `Fecha de emisión: ${representacion.fechaEmision}`,
    `Moneda: ${representacion.moneda}`,
    `Forma de pago: ${representacion.formaPago}`,
  ];
}

/** El documento que modifica la nota, su tipo y su motivo; nada si no es una nota. */
export function lineasDeNota(nota: NotaImpresa | null): string[] {
  if (nota === null) return [];
  return [`Documento que modifica: ${nota.documentoQueModifica}`, `Tipo de nota: ${nota.tipoNota}`, `Motivo: ${nota.motivo}`];
}

export function lineaDeHash(hash: string | null): string | null {
  return hash === null ? null : `${PREFIJO_HASH}${hash}`;
}
