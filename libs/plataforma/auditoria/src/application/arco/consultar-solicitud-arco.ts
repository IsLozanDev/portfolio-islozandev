import type { AporteArco } from '../../domain/arco/aporte-arco.js';
import type { RepositorioAportesArco } from '../ports/aportes-arco.port.js';
import { solicitudExistente } from './dependencias-arco.js';
import type { DependenciasConsultaArco } from './listar-solicitudes-arco.js';
import { PlazoRestante, type SolicitudArcoConPlazo } from './plazo-restante.js';

export interface DependenciasDetalleArco extends DependenciasConsultaArco {
  aportes: Pick<RepositorioAportesArco, 'deSolicitud'>;
}

export interface DetalleSolicitudArco extends SolicitudArcoConPlazo {
  aportes: AporteArco[];
}

/** Detalle con titular, documento, alertas emitidas, días hábiles restantes, lo que dejó la atención y los aportes. */
export class ConsultarSolicitudArco {
  constructor(private readonly dependencias: DependenciasDetalleArco) {}

  async ejecutar(id: string): Promise<DetalleSolicitudArco> {
    const { unidadDeTrabajo, reloj, repositorio, calendario, aportes } = this.dependencias;
    const leido = await unidadDeTrabajo.run(async () => ({
      solicitud: await solicitudExistente(repositorio, id),
      aportes: await aportes.deSolicitud(id),
    }));
    return { ...(await new PlazoRestante(calendario, reloj.now()).de(leido.solicitud)), aportes: leido.aportes };
  }
}
