import { ETIQUETAS_CANAL_ARCO, ETIQUETAS_DECISION_ARCO, ETIQUETAS_TIPO_DOCUMENTO } from '../models/derechos-arco';
import {
  MENSAJES_DETALLE_ARCO,
  textoAportesConError,
  textoAportesPendientes,
  textoCantidadAportes,
  textoRecibidaVence,
  textoTitular,
} from '../models/mensajes-arco';
import type { AporteArco, SolicitudArcoDetalle } from '../models/solicitud-arco';
import { formatearDia } from './formato-arco';

export type SeccionDetalleArco = 'solicitud' | 'aportes' | 'decision';

export interface ResumenesDetalleArco {
  solicitud: string;
  titular: string;
  aportes: string;
  decision: string;
}

const SEPARADOR_RESUMEN = ' · ';

/** La sección del paso pendiente, que se abre al cargar (spec 67); el titular queda contraído. */
export function seccionPendiente({ estado, decision }: Pick<SolicitudArcoDetalle, 'estado' | 'decision'>): SeccionDetalleArco {
  if (estado === 'REGISTRADA') return 'solicitud';
  if (estado === 'EN_ATENCION' && decision === null) return 'aportes';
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
    conError > 0 ? textoAportesConError(conError) : null,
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
    decision: solicitud.decision ? ETIQUETAS_DECISION_ARCO[solicitud.decision] : MENSAJES_DETALLE_ARCO.sinDecision,
  };
}
