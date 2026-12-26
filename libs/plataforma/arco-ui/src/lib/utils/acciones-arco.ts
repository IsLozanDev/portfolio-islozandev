import { DECISIONES_ARCO, DECISIONES_CON_APORTE_EN_ERROR, DERECHOS_CON_EJECUCION_MANUAL, type DecisionArco } from '../models/derechos-arco';
import { ESTADOS_ABIERTOS } from '../models/estados-arco';
import type { AporteArco, SolicitudArcoDetalle } from '../models/solicitud-arco';
import { cancelacionPorEjecutar, tieneEjecutorEnError } from './resumen-cancelacion';

/** Con algún ejecutor en ERROR, el mismo botón reintenta solo esos (spec 68). */
export type ModoCancelacion = 'ejecutar' | 'reintentar';

export interface AccionesArco {
  iniciarAtencion: boolean;
  reintentarAportes: boolean;
  decidir: boolean;
  prorrogar: boolean;
  marcarEjecutada: boolean;
  ejecutarCancelacion: ModoCancelacion | null;
  responder: boolean;
  descargarCompilado: boolean;
}

export type DatosAccionesArco = Pick<
  SolicitudArcoDetalle,
  'estado' | 'derecho' | 'decision' | 'ejecutadaEn' | 'prorrogada' | 'vencida' | 'aportes' | 'compiladoArchivoId' | 'cancelacion'
>;

export function tieneAporteEnError(aportes: readonly AporteArco[]): boolean {
  return aportes.some((aporte) => aporte.estado === 'ERROR');
}

/** Con un aporte en ERROR la API no deja responder un PROCEDE: solo PROCEDE_PARCIAL o IMPROCEDENTE. */
export function decisionesPermitidas(aportes: readonly AporteArco[]): readonly DecisionArco[] {
  return tieneAporteEnError(aportes) ? DECISIONES_CON_APORTE_EN_ERROR : DECISIONES_ARCO;
}

function puedeResponder({ estado, derecho, decision, ejecutadaEn }: DatosAccionesArco): boolean {
  if (estado === 'EN_ATENCION') return derecho === 'ACCESO' && decision !== null;
  return estado === 'EN_EJECUCION' && ejecutadaEn !== null;
}

function modoCancelacion(solicitud: DatosAccionesArco): ModoCancelacion | null {
  if (!cancelacionPorEjecutar(solicitud)) return null;
  return tieneEjecutorEnError(solicitud.cancelacion) ? 'reintentar' : 'ejecutar';
}

/**
 * Lo que admite la API (specs 65 y 68) para el estado y el derecho. Una CANCELACION no se marca ejecutada a mano:
 * se ejecuta en los sistemas.
 */
export function accionesDe(solicitud: DatosAccionesArco): AccionesArco {
  const { estado, derecho, decision, ejecutadaEn, prorrogada, vencida, aportes, compiladoArchivoId } = solicitud;
  const enAtencion = estado === 'EN_ATENCION';
  const enEjecucion = estado === 'EN_EJECUCION';
  return {
    iniciarAtencion: estado === 'REGISTRADA',
    reintentarAportes: enAtencion && tieneAporteEnError(aportes),
    decidir: enAtencion && decision === null,
    prorrogar: ESTADOS_ABIERTOS.includes(estado) && !vencida && !prorrogada,
    marcarEjecutada: enEjecucion && ejecutadaEn === null && DERECHOS_CON_EJECUCION_MANUAL.includes(derecho),
    ejecutarCancelacion: modoCancelacion(solicitud),
    responder: puedeResponder(solicitud),
    descargarCompilado: compiladoArchivoId !== null,
  };
}
