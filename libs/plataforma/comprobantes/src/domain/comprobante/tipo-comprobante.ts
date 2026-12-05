import { SerieNoCorrespondeError } from '../errores.js';

/** Tipo del comando y su código SUNAT (cat. 01), que es el que guarda fe.comprobante.tipo. Las notas son del spec 54. */
export const CODIGO_SUNAT_POR_TIPO = { FACTURA: '01', BOLETA: '03', NOTA_CREDITO: '07', NOTA_DEBITO: '08' } as const;
export type TipoComprobante = keyof typeof CODIGO_SUNAT_POR_TIPO;
export type CodigoTipoComprobante = (typeof CODIGO_SUNAT_POR_TIPO)[TipoComprobante];
/** Los que se emiten con `POST /v1/fe/comprobantes`; las notas van sobre uno de ellos. */
export const TIPOS_COMPROBANTE = ['FACTURA', 'BOLETA'] as const satisfies readonly TipoComprobante[];
export type TipoEmision = (typeof TIPOS_COMPROBANTE)[number];
export const TIPOS_NOTA = ['NOTA_CREDITO', 'NOTA_DEBITO'] as const satisfies readonly TipoComprobante[];
export type TipoNotaComprobante = (typeof TIPOS_NOTA)[number];

/** TR-RN-017: la factura va en series F###; la boleta, en B###; la nota, en la letra de su origen. */
const PREFIJO_SERIE: Record<TipoEmision, string> = { FACTURA: 'F', BOLETA: 'B' };
const FORMATO_SERIE = /^[FB][A-Z0-9]{3}$/;

export const MONEDAS = ['PEN', 'USD'] as const;
export type Moneda = (typeof MONEDAS)[number];
export const FORMAS_PAGO = ['CONTADO', 'CREDITO'] as const;
export type FormaPago = (typeof FORMAS_PAGO)[number];
export const MODOS_ENVIO = ['INDIVIDUAL', 'RESUMEN'] as const;
export type ModoEnvio = (typeof MODOS_ENVIO)[number];
export const MODO_ENVIO_POR_DEFECTO: ModoEnvio = 'INDIVIDUAL';

/** Los mismos que el CHECK de fe.comprobante.estado. ENVIADO (Nubefact) aún no se usa; ANULADO sale de la baja (spec 55). */
export const ESTADOS_COMPROBANTE = ['PENDIENTE_ENVIO', 'ENVIADO', 'ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'RECHAZADO', 'ANULADO'] as const;
export type EstadoComprobante = (typeof ESTADOS_COMPROBANTE)[number];
export const ESTADO_INICIAL_COMPROBANTE: EstadoComprobante = 'PENDIENTE_ENVIO';

/** La respuesta de SUNAT que cierra el envío: desde aquí el comprobante no cambia (TR-RN-022, trigger de 01x). */
export const ESTADOS_FINALES = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'RECHAZADO'] as const satisfies readonly EstadoComprobante[];
export type EstadoFinal = (typeof ESTADOS_FINALES)[number];

export function esEstadoFinal(estado: string): estado is EstadoFinal {
  return (ESTADOS_FINALES as readonly string[]).includes(estado);
}

/** El correlativo de un comprobante SUNAT tiene 8 dígitos (ck_serie_sunat de seq). */
export const DIGITOS_NUMERO_COMPROBANTE = 8;

export function esNota(tipo: TipoComprobante): tipo is TipoNotaComprobante {
  return (TIPOS_NOTA as readonly string[]).includes(tipo);
}

export function tipoDesdeCodigo(codigo: string): TipoComprobante {
  const tipo = [...TIPOS_COMPROBANTE, ...TIPOS_NOTA].find((candidato) => CODIGO_SUNAT_POR_TIPO[candidato] === codigo);
  if (!tipo) throw new SerieNoCorrespondeError(`Tipo de comprobante desconocido: ${codigo}`);
  return tipo;
}

export function exigirSerieDelTipo(tipo: TipoEmision, serie: string): void {
  if (FORMATO_SERIE.test(serie) && serie.startsWith(PREFIJO_SERIE[tipo])) return;
  throw new SerieNoCorrespondeError(`La serie ${serie} no corresponde a ${tipo === 'FACTURA' ? 'una factura (F###)' : 'una boleta (B###)'}`);
}

/** La letra de la serie del origen: F para una factura, B para una boleta. */
export function letraDeSerie(serie: string): string {
  return serie.charAt(0);
}

/** TR-RN-017: la nota de una factura va en una serie F###; la de una boleta, en una B###. */
export function exigirSerieDeNota(serie: string, serieOrigen: string): void {
  const letra = letraDeSerie(serieOrigen);
  if (FORMATO_SERIE.test(serie) && serie.startsWith(letra)) return;
  throw new SerieNoCorrespondeError(`La serie ${serie} no corresponde a la nota: debe ser ${letra}###, como la de su origen`);
}

export function formatearNumero(serie: string, numero: number): string {
  return `${serie}-${String(numero).padStart(DIGITOS_NUMERO_COMPROBANTE, '0')}`;
}
