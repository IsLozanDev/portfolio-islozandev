import type { TonoEstado } from '@vitrina/shared/ui';

/** Los mismos que el CHECK de aud.solicitud_arco.estado (specs 64 y 65). */
export const ESTADOS_ARCO = ['REGISTRADA', 'EN_ATENCION', 'EN_EJECUCION', 'RESPONDIDA', 'IMPROCEDENTE', 'CERRADA'] as const;
export type EstadoArco = (typeof ESTADOS_ARCO)[number];

/** Con el plazo corriendo: la bandeja las muestra por defecto. */
export const ESTADOS_ABIERTOS: readonly EstadoArco[] = ['REGISTRADA', 'EN_ATENCION', 'EN_EJECUCION'];

export const TONOS_ESTADO_ARCO: Readonly<Record<EstadoArco, TonoEstado>> = {
  REGISTRADA: 'neutro',
  EN_ATENCION: 'info',
  EN_EJECUCION: 'advertencia',
  RESPONDIDA: 'exito',
  IMPROCEDENTE: 'neutro',
  CERRADA: 'exito',
};

export const ETIQUETAS_ESTADO_ARCO: Readonly<Record<EstadoArco, string>> = {
  REGISTRADA: 'Registrada',
  EN_ATENCION: 'En atención',
  EN_EJECUCION: 'En ejecución',
  RESPONDIDA: 'Respondida',
  IMPROCEDENTE: 'Improcedente',
  CERRADA: 'Cerrada',
};

/** Los mismos que el CHECK de aud.aporte_arco.estado (spec 65). */
export const ESTADOS_APORTE = ['PENDIENTE', 'APORTADO', 'SIN_DATOS', 'ERROR'] as const;
export type EstadoAporte = (typeof ESTADOS_APORTE)[number];

export const TONOS_ESTADO_APORTE: Readonly<Record<EstadoAporte, TonoEstado>> = {
  PENDIENTE: 'advertencia',
  APORTADO: 'exito',
  SIN_DATOS: 'neutro',
  ERROR: 'error',
};

export const ETIQUETAS_ESTADO_APORTE: Readonly<Record<EstadoAporte, string>> = {
  PENDIENTE: 'Pendiente',
  APORTADO: 'Aportado',
  SIN_DATOS: 'Sin datos',
  ERROR: 'Error',
};

/** Los mismos que el CHECK de aud.cancelacion_arco.resultado (spec 68). */
export const RESULTADOS_CANCELACION = ['PENDIENTE', 'ANONIMIZADO', 'BLOQUEADO_LEGAL', 'SIN_DATOS', 'ERROR'] as const;
export type ResultadoCancelacion = (typeof RESULTADOS_CANCELACION)[number];

export const TONOS_RESULTADO_CANCELACION: Readonly<Record<ResultadoCancelacion, TonoEstado>> = {
  PENDIENTE: 'info',
  ANONIMIZADO: 'exito',
  BLOQUEADO_LEGAL: 'advertencia',
  SIN_DATOS: 'neutro',
  ERROR: 'error',
};

export const ETIQUETAS_RESULTADO_CANCELACION: Readonly<Record<ResultadoCancelacion, string>> = {
  PENDIENTE: 'Pendiente',
  ANONIMIZADO: 'Anonimizado',
  BLOQUEADO_LEGAL: 'Bloqueado por ley',
  SIN_DATOS: 'Sin datos',
  ERROR: 'Error',
};

/** Nombre de los aportantes de plataforma (spec 65); los de productos se muestran con su código. */
const ETIQUETAS_APORTANTE: Readonly<Record<string, string>> = {
  PER: 'Personas (PER)',
  AUD: 'Auditoría (AUD)',
};

export function etiquetaDeAportante(aportante: string): string {
  return ETIQUETAS_APORTANTE[aportante] ?? aportante;
}
