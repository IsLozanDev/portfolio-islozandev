import type { EstadoComprobante } from '../comprobante/tipo-comprobante.js';

/** Los que van al registro (TR-RF-064): los aceptados y los anulados (con montos en cero). RECHAZADO nunca. */
export const ESTADOS_INCLUIDOS = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'ANULADO'] as const satisfies readonly EstadoComprobante[];

/** Los que esperan la respuesta de SUNAT: no van al registro y el «Resumen» dice cuántos quedaron fuera. */
export const ESTADOS_PENDIENTES = ['PENDIENTE_ENVIO', 'ENVIADO'] as const satisfies readonly EstadoComprobante[];

export const ESTADO_ANULADO: EstadoComprobante = 'ANULADO';

/** TXT de reemplazo de la propuesta RVIE de SIRE, o Excel con detalle y resumen. */
export const FORMATOS_REGISTRO = ['SIRE_TXT', 'XLSX'] as const;
export type FormatoRegistro = (typeof FORMATOS_REGISTRO)[number];
