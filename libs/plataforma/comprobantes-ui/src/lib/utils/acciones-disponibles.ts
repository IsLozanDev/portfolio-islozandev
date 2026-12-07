import type { DetalleMonitor } from '../models/comprobante-monitor';
import type { EstadoComprobante } from '../models/estado-comprobante';
import { PERMISOS_FE_UI } from '../models/permisos-fe';

const ESTADO_REENVIABLE: EstadoComprobante = 'PENDIENTE_ENVIO';
const MODO_REENVIABLE = 'INDIVIDUAL';
/** Solo un comprobante aceptado por SUNAT se da de baja (spec 55). */
const ESTADOS_CON_BAJA: readonly EstadoComprobante[] = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'];

export interface AccionesDisponibles {
  reenviar: boolean;
  comunicarBaja: boolean;
  descargarPdf: boolean;
}

type TienePermiso = (permiso: string) => boolean;

/**
 * Lo que el detalle ofrece según estado, modo de envío y permisos. Un rechazado no se reenvía (TR-CA-160) y una
 * boleta que va por resumen diario tampoco. El plazo de baja lo decide la API: la UI muestra su mensaje.
 */
export function accionesDisponibles(detalle: Pick<DetalleMonitor, 'estado' | 'modoEnvio'>, tienePermiso: TienePermiso): AccionesDisponibles {
  return {
    reenviar: detalle.estado === ESTADO_REENVIABLE && detalle.modoEnvio === MODO_REENVIABLE && tienePermiso(PERMISOS_FE_UI.reenviar),
    comunicarBaja: ESTADOS_CON_BAJA.includes(detalle.estado) && tienePermiso(PERMISOS_FE_UI.baja),
    descargarPdf: tienePermiso(PERMISOS_FE_UI.pdf),
  };
}
