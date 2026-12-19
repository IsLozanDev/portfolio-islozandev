import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import { atenderSolicitudArco, type SolicitudEnVersion } from './atender-solicitud-arco.js';
import { ACCIONES_ARCO } from './auditoria-arco.js';
import type { DependenciasArco } from './dependencias-arco.js';

/** El responsable confirma que la rectificación, oposición o cancelación aprobada ya se hizo en los sistemas. */
export class MarcarEjecucionArco {
  constructor(private readonly dependencias: DependenciasArco) {}

  ejecutar(pedido: SolicitudEnVersion): Promise<SolicitudArco> {
    return atenderSolicitudArco(this.dependencias, pedido, ACCIONES_ARCO.ejecutar, (solicitud, ahora) => solicitud.marcarEjecutada(ahora));
  }
}
