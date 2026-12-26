import { ETIQUETAS_CANAL_ARCO, ETIQUETAS_DECISION_ARCO, ETIQUETAS_TIPO_DOCUMENTO } from '../models/derechos-arco';
import {
  MENSAJES_DETALLE_ARCO,
  textoAportesPendientes,
  textoCantidadAportes,
  textoConError,
  textoRecibidaVence,
  textoTitular,
} from '../models/mensajes-arco';
import type { AporteArco, SolicitudArcoDetalle } from '../models/solicitud-arco';
import { formatearDia } from './formato-arco';
import { cancelacionPorEjecutar, esCancelacionProcedente, resumenCancelacion, tieneEjecutorEnError } from './resumen-cancelacion';

export type SeccionDetalleArco = 'solicitud' | 'aportes' | 'cancelacion' | 'decision';

export interface ResumenesDetalleArco {
  solicitud: string;
  titular: string;
  aportes: string;
  cancelacion: string;
  decision: string;
}

type DatosSeccionPendiente = Pick<SolicitudArcoDetalle, 'estado' | 'decision' | 'derecho' | 'ejecutadaEn' | 'cancelacion'>;

const SEPARADOR_RESUMEN = ' · ';

/** Una cancelación por ejecutar o con un sistema en ERROR abre su sección en vez de «Decisión y respuesta» (spec 68b). */
function cancelacionPorAtender(solicitud: DatosSeccionPendiente): boolean {
  if (cancelacionPorEjecutar(solicitud)) return true;
  return esCancelacionProcedente(solicitud) && tieneEjecutorEnError(solicitud.cancelacion);
}

/** La sección del paso pendiente, que se abre al cargar (specs 67 y 68b); el titular queda contraído. */
export function seccionPendiente(solicitud: DatosSeccionPendiente): SeccionDetalleArco {
  const { estado, decision } = solicitud;
  if (estado === 'REGISTRADA') return 'solicitud';
  if (estado === 'EN_ATENCION' && decision === null) return 'aportes';
  if (cancelacionPorAtender(solicitud)) return 'cancelacion';
  return 'decision';
}

function contarPorEstado(aportes: readonly AporteArco[], estado: AporteArco['estado']): number {
  return aportes.filter((aporte) => aporte.estado === estado).length;
}

function resumenAportes(aportes: readonly AporteArco[]): string {
  if (aportes.length === 0) return MENSAJES_DETALLE_ARCO.sinAportes;
  const conError = contarPorEstado(aportes, 'ERROR');
  const pendientes = contarPorEstado(aportes, 'PENDIENTE');
  return [
    textoCantidadAportes(aportes.length),
    conError > 0 ? textoConError(conError) : null,
    pendientes > 0 ? textoAportesPendientes(pendientes) : null,
  ]
    .filter((parte) => parte !== null)
    .join(SEPARADOR_RESUMEN);
}

/** Lo que dice cada sección contraída. */
export function resumenesDe(solicitud: SolicitudArcoDetalle): ResumenesDetalleArco {
  const { titular } = solicitud;
  return {
    solicitud: textoRecibidaVence(ETIQUETAS_CANAL_ARCO[solicitud.canal], formatearDia(solicitud.recibidaEn), formatearDia(solicitud.venceEn)),
    titular: textoTitular(titular.nombre, ETIQUETAS_TIPO_DOCUMENTO[titular.tipoDocumento], titular.numeroDocumento),
    aportes: resumenAportes(solicitud.aportes),
    cancelacion: resumenCancelacion(solicitud),
    decision: solicitud.decision ? ETIQUETAS_DECISION_ARCO[solicitud.decision] : MENSAJES_DETALLE_ARCO.sinDecision,
  };
}
