/**
 * Respuesta común de un PSE u OSE a un comprobante enviado. `CREDENCIAL_INVALIDA`: el proveedor no procesó el
 * comprobante por la configuración del emisor (usuario o clave SOL, certificado, URL); reintentar no lo arregla.
 * `YA_REGISTRADO` (spec 56b): el proveedor ya tiene el comprobante (SUNAT `1033`); hay que consultar cómo quedó.
 * `NO_EXISTE` y `CONSULTA_NO_DISPONIBLE` solo salen de `consultarCdr`.
 */
export const RESULTADOS_PSE = [
  'ACEPTADO',
  'ACEPTADO_CON_OBSERVACIONES',
  'RECHAZADO',
  'ERROR_TECNICO',
  'EN_PROCESO',
  'CREDENCIAL_INVALIDA',
  'YA_REGISTRADO',
  'NO_EXISTE',
  'CONSULTA_NO_DISPONIBLE',
] as const;
export type ResultadoPse = (typeof RESULTADOS_PSE)[number];

/** Nunca lleva el token ni la URL con credenciales. */
export interface RespuestaPse {
  resultado: ResultadoPse;
  codigo: string | null;
  descripcion: string | null;
  observaciones: string[];
  hash?: string;
  enlaces?: Record<string, string>;
  /** XML firmado enviado (SUNAT directo). El 52 lo guarda en ARC. */
  xmlFirmado?: Uint8Array;
  /** ZIP del CDR tal como lo devuelve SUNAT. El 52 lo guarda en ARC. */
  cdr?: Uint8Array;
}

export function fueAceptado(resultado: ResultadoPse): boolean {
  return resultado === 'ACEPTADO' || resultado === 'ACEPTADO_CON_OBSERVACIONES';
}

/**
 * Spec 55: respuesta de `sendSummary` a un resumen diario o una comunicación de baja. `TICKET`: SUNAT lo recibió y
 * el resultado se consulta con el ticket. `NO_SOPORTADO`: el proveedor no tiene el servicio (Nubefact).
 */
export const RESULTADOS_ENVIO_ASINCRONO = ['TICKET', 'RECHAZADO', 'ERROR_TECNICO', 'CREDENCIAL_INVALIDA', 'NO_SOPORTADO'] as const;
export type ResultadoEnvioAsincrono = (typeof RESULTADOS_ENVIO_ASINCRONO)[number];

/** El XML firmado de un comprobante del resumen, para ARC y el hash del comprobante. */
export interface FirmaComprobante {
  comprobanteId: string;
  hash: string;
  xmlFirmado: Uint8Array;
}

export interface RespuestaEnvioAsincrono {
  resultado: ResultadoEnvioAsincrono;
  ticket: string | null;
  codigo: string | null;
  descripcion: string | null;
  /** El RC o RA firmado que se envió. */
  xmlFirmado?: Uint8Array;
  /** Solo en el resumen: los comprobantes ADICIONAR que el adaptador firmó. */
  firmas?: FirmaComprobante[];
}
