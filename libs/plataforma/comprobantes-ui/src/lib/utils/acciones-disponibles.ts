import type { DetalleMonitor } from '../models/comprobante-monitor';
import type { EstadoComprobante, TipoComprobante } from '../models/estado-comprobante';
import { PERMISOS_FE_UI } from '../models/permisos-fe';

const ESTADO_REENVIABLE: EstadoComprobante = 'PENDIENTE_ENVIO';
const MODO_REENVIABLE = 'INDIVIDUAL';
/** Solo sobre un comprobante aceptado por SUNAT se comunica la baja (spec 55) o se emite una nota de crédito (54). */
const ESTADOS_ACEPTADOS: readonly EstadoComprobante[] = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'];
/** Factura y boleta: no se emite una nota sobre otra nota. */
const TIPOS_CON_NOTA_CREDITO: readonly TipoComprobante[] = ['01', '03'];

export interface AccionesDisponibles {
  reenviar: boolean;
  comunicarBaja: boolean;
  descargarPdf: boolean;
  notaCredito: boolean;
}

type TienePermiso = (permiso: string) => boolean;

/**
 * Lo que el detalle ofrece según tipo, estado, modo de envío y permisos. Un rechazado no se reenvía (TR-CA-160) y una
 * boleta que va por resumen diario tampoco. El plazo de baja lo decide la API: la UI muestra su mensaje.
 */
export function accionesDisponibles(detalle: Pick<DetalleMonitor, 'tipo' | 'estado' | 'modoEnvio'>, tienePermiso: TienePermiso): AccionesDisponibles {
  const aceptado = ESTADOS_ACEPTADOS.includes(detalle.estado);
  return {
    reenviar: detalle.estado === ESTADO_REENVIABLE && detalle.modoEnvio === MODO_REENVIABLE && tienePermiso(PERMISOS_FE_UI.reenviar),
    comunicarBaja: aceptado && tienePermiso(PERMISOS_FE_UI.baja),
    descargarPdf: tienePermiso(PERMISOS_FE_UI.pdf),
    notaCredito: aceptado && TIPOS_CON_NOTA_CREDITO.includes(detalle.tipo) && tienePermiso(PERMISOS_FE_UI.notaCredito),
  };
}
