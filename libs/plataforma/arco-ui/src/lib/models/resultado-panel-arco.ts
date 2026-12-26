import type { ErrorArco } from './error-arco';
import type { SolicitudArcoDetalle } from './solicitud-arco';

export interface DatosPanelArco {
  solicitud: SolicitudArcoDetalle;
}

/**
 * Con lo que se cierra un panel de la atención. Un 409 por cambio de la solicitud o un 403 cierran el panel y los
 * atiende el detalle; los demás errores se ven en el panel, sin perder lo escrito. Cerrar sin guardar no devuelve nada.
 */
export type ResultadoPanelArco = { tipo: 'hecho'; solicitud: SolicitudArcoDetalle } | { tipo: 'error'; error: ErrorArco };

/** El error deja de ser del panel: lo resuelve la página (recarga o sin permiso). */
export function esErrorDelDetalle(error: ErrorArco): boolean {
  return error.esSolicitudCambiada || error.esProhibido;
}
