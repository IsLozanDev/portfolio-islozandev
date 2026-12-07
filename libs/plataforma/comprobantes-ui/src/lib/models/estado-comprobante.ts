import type { TonoEstado } from '@vitrina/shared/ui';

/** Los mismos que el CHECK de fe.comprobante.estado, en el orden de los contadores del monitor. */
export const ESTADOS_COMPROBANTE = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'ENVIADO', 'PENDIENTE_ENVIO', 'RECHAZADO', 'ANULADO'] as const;
export type EstadoComprobante = (typeof ESTADOS_COMPROBANTE)[number];

export const TONOS_ESTADO_COMPROBANTE: Readonly<Record<EstadoComprobante, TonoEstado>> = {
  ACEPTADO: 'exito',
  ACEPTADO_CON_OBSERVACIONES: 'advertencia',
  ENVIADO: 'info',
  PENDIENTE_ENVIO: 'advertencia',
  RECHAZADO: 'error',
  ANULADO: 'neutro',
};

export const ETIQUETAS_ESTADO_COMPROBANTE: Readonly<Record<EstadoComprobante, string>> = {
  ACEPTADO: 'Aceptado',
  ACEPTADO_CON_OBSERVACIONES: 'Aceptado con observaciones',
  ENVIADO: 'Enviado',
  PENDIENTE_ENVIO: 'Pendiente de envío',
  RECHAZADO: 'Rechazado',
  ANULADO: 'Anulado',
};

/** Códigos SUNAT (cat. 01) que lista el monitor. */
export const TIPOS_COMPROBANTE = ['01', '03', '07', '08'] as const;
export type TipoComprobante = (typeof TIPOS_COMPROBANTE)[number];

export const ETIQUETAS_TIPO_COMPROBANTE: Readonly<Record<TipoComprobante, string>> = {
  '01': 'Factura',
  '03': 'Boleta',
  '07': 'Nota de crédito',
  '08': 'Nota de débito',
};

export type Moneda = 'PEN' | 'USD';

export const MODOS_ENVIO = ['INDIVIDUAL', 'RESUMEN'] as const;
export type ModoEnvio = (typeof MODOS_ENVIO)[number];

export const ETIQUETAS_MODO_ENVIO: Readonly<Record<ModoEnvio, string>> = {
  INDIVIDUAL: 'Individual',
  RESUMEN: 'Resumen diario',
};

/** Los mismos que el CHECK de fe.envio.resultado. */
export type ResultadoEnvio =
  | 'ACEPTADO'
  | 'ACEPTADO_CON_OBSERVACIONES'
  | 'RECHAZADO'
  | 'ERROR_TECNICO'
  | 'CREDENCIAL_INVALIDA'
  | 'NO_ENVIADO'
  | 'YA_REGISTRADO'
  | 'CONSULTA_CDR';

export const TONOS_RESULTADO_ENVIO: Readonly<Record<ResultadoEnvio, TonoEstado>> = {
  ACEPTADO: 'exito',
  ACEPTADO_CON_OBSERVACIONES: 'advertencia',
  RECHAZADO: 'error',
  ERROR_TECNICO: 'advertencia',
  CREDENCIAL_INVALIDA: 'error',
  NO_ENVIADO: 'neutro',
  YA_REGISTRADO: 'info',
  CONSULTA_CDR: 'info',
};

export const ETIQUETAS_RESULTADO_ENVIO: Readonly<Record<ResultadoEnvio, string>> = {
  ACEPTADO: 'Aceptado',
  ACEPTADO_CON_OBSERVACIONES: 'Con observaciones',
  RECHAZADO: 'Rechazado',
  ERROR_TECNICO: 'Error técnico',
  CREDENCIAL_INVALIDA: 'Credencial inválida',
  NO_ENVIADO: 'No enviado',
  YA_REGISTRADO: 'Ya registrado',
  CONSULTA_CDR: 'Consulta del CDR',
};
