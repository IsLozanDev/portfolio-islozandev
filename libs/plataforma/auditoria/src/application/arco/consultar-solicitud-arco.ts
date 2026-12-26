import type { AporteArco } from '../../domain/arco/aporte-arco.js';
import type { EjecucionCancelacion } from '../../domain/arco/cancelacion-arco.js';
import type { RepositorioAportesArco } from '../ports/aportes-arco.port.js';
import type { RepositorioCancelacionArco } from '../ports/cancelacion-arco.port.js';
import { solicitudExistente } from './dependencias-arco.js';
import type { DependenciasConsultaArco } from './listar-solicitudes-arco.js';
import { PlazoRestante, type SolicitudArcoConPlazo } from './plazo-restante.js';

export interface DependenciasDetalleArco extends DependenciasConsultaArco {
  aportes: Pick<RepositorioAportesArco, 'deSolicitud'>;
  cancelaciones: Pick<RepositorioCancelacionArco, 'deSolicitud'>;
}

export interface DetalleSolicitudArco extends SolicitudArcoConPlazo {
  aportes: AporteArco[];
  /** Spec 68: lo que cada ejecutor hizo en una CANCELACION; vacío en los demás derechos o antes de ejecutarla. */
  cancelacion: EjecucionCancelacion[];
}

/** Detalle con titular, documento, alertas emitidas, días hábiles restantes, lo que dejó la atención, los aportes y la cancelación. */
export class ConsultarSolicitudArco {
  constructor(private readonly dependencias: DependenciasDetalleArco) {}

  async ejecutar(id: string): Promise<DetalleSolicitudArco> {
    const { unidadDeTrabajo, reloj, repositorio, calendario, aportes, cancelaciones } = this.dependencias;
    const leido = await unidadDeTrabajo.run(async () => ({
      solicitud: await solicitudExistente(repositorio, id),
      aportes: await aportes.deSolicitud(id),
      cancelacion: await cancelaciones.deSolicitud(id),
    }));
    return { ...(await new PlazoRestante(calendario, reloj.now()).de(leido.solicitud)), aportes: leido.aportes, cancelacion: leido.cancelacion };
  }
}
