import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import { atenderSolicitudArco, type SolicitudEnVersion } from './atender-solicitud-arco.js';
import { ACCIONES_ARCO } from './auditoria-arco.js';
import type { DependenciasArco } from './dependencias-arco.js';
import type { RecolectarAportesArco } from './recolectar-aportes-arco.js';

export interface DependenciasInicioAtencion extends DependenciasArco {
  recolector: Pick<RecolectarAportesArco, 'ejecutar'>;
}

/**
 * TR-RF-089: el responsable empieza a atender la solicitud. Pasa de REGISTRADA a EN_ATENCION y en la misma transacción
 * recolecta los aportes de datos. Repetirlo vuelve a consultar a los aportantes que quedaron en PENDIENTE o ERROR.
 */
export class IniciarAtencionArco {
  constructor(private readonly dependencias: DependenciasInicioAtencion) {}

  ejecutar(pedido: SolicitudEnVersion): Promise<SolicitudArco> {
    return atenderSolicitudArco(this.dependencias, pedido, ACCIONES_ARCO.iniciarAtencion, async (solicitud, ahora) => {
      solicitud.iniciarAtencion(ahora);
      const aportes = await this.dependencias.recolector.ejecutar(solicitud, ahora);
      return { aportes: aportes.map(({ aportante, estado, intentos }) => ({ aportante, estado, intentos })) };
    });
  }
}
