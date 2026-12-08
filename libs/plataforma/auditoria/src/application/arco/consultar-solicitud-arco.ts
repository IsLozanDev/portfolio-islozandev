import { solicitudExistente } from './dependencias-arco.js';
import type { DependenciasConsultaArco } from './listar-solicitudes-arco.js';
import { PlazoRestante, type SolicitudArcoConPlazo } from './plazo-restante.js';

/** Detalle con titular, documento, alertas emitidas y días hábiles restantes. */
export class ConsultarSolicitudArco {
  constructor(private readonly dependencias: DependenciasConsultaArco) {}

  async ejecutar(id: string): Promise<SolicitudArcoConPlazo> {
    const { unidadDeTrabajo, reloj, repositorio, calendario } = this.dependencias;
    const solicitud = await unidadDeTrabajo.run(() => solicitudExistente(repositorio, id));
    return new PlazoRestante(calendario, reloj.now()).de(solicitud);
  }
}
