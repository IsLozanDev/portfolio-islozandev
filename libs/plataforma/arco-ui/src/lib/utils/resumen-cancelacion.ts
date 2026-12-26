import { DECISIONES_PROCEDENTES } from '../models/derechos-arco';
import { MENSAJES_CANCELACION_ARCO, SIN_DATO, textoConError, textoEjecutadaEl } from '../models/mensajes-arco';
import type { EjecucionCancelacionArco, SolicitudArcoDetalle } from '../models/solicitud-arco';
import { etiquetaDeCampo } from './etiqueta-campo';
import { formatearFechaHora } from './formato-arco';

const SEPARADOR_CONTEOS = ' · ';

/** Una CANCELACION decidida PROCEDE o PROCEDE_PARCIAL: la única que se ejecuta en los sistemas (spec 68). */
export function esCancelacionProcedente({ derecho, decision }: Pick<SolicitudArcoDetalle, 'derecho' | 'decision'>): boolean {
  return derecho === 'CANCELACION' && decision !== null && DECISIONES_PROCEDENTES.includes(decision);
}

/** Una CANCELACION procedente en ejecución, todavía sin `ejecutada_en` (spec 68). */
export function cancelacionPorEjecutar(solicitud: Pick<SolicitudArcoDetalle, 'derecho' | 'decision' | 'estado' | 'ejecutadaEn'>): boolean {
  return esCancelacionProcedente(solicitud) && solicitud.estado === 'EN_EJECUCION' && solicitud.ejecutadaEn === null;
}

export function ejecutoresEnError(cancelacion: readonly EjecucionCancelacionArco[]): number {
  return cancelacion.filter((ejecucion) => ejecucion.resultado === 'ERROR').length;
}

export function tieneEjecutorEnError(cancelacion: readonly EjecucionCancelacionArco[]): boolean {
  return ejecutoresEnError(cancelacion) > 0;
}

/** Cabecera de la sección «Cancelación»: los errores primero, después si ya quedó ejecutada. */
export function resumenCancelacion({ cancelacion, ejecutadaEn }: Pick<SolicitudArcoDetalle, 'cancelacion' | 'ejecutadaEn'>): string {
  const conError = ejecutoresEnError(cancelacion);
  if (conError > 0) return textoConError(conError);
  if (ejecutadaEn) return textoEjecutadaEl(formatearFechaHora(ejecutadaEn));
  return MENSAJES_CANCELACION_ARCO.pendiente;
}

/** Los conteos de un ejecutor como texto: `{ contactos: 2, direcciones: 1 }` → «Contactos: 2 · Direcciones: 1». */
export function textoConteosCancelacion(detalle: EjecucionCancelacionArco['detalle']): string {
  const conteos = Object.entries(detalle ?? {});
  if (conteos.length === 0) return SIN_DATO;
  return conteos.map(([clave, cantidad]) => `${etiquetaDeCampo(clave)}: ${cantidad}`).join(SEPARADOR_CONTEOS);
}
