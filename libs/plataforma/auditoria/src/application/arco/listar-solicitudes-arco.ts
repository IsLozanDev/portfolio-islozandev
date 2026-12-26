import { fechaEnPeru } from '../../domain/arco/numero-arco.js';
import type { CalendarioArco } from '../ports/dependencias-externas-arco.port.js';
import type { FiltroSolicitudesArco } from '../ports/solicitudes-arco.port.js';
import type { DependenciasArco } from './dependencias-arco.js';
import { PlazoRestante, type SolicitudArcoConPlazo } from './plazo-restante.js';

export interface DependenciasConsultaArco extends Pick<DependenciasArco, 'unidadDeTrabajo' | 'reloj' | 'repositorio'> {
  calendario: CalendarioArco;
}

export interface ListadoSolicitudesArcoConPlazo {
  items: SolicitudArcoConPlazo[];
  total: number;
}

/** Bandeja del tenant, de la más reciente a la más antigua (las abiertas, por vencimiento), con los días hábiles que le quedan a cada una. */
export class ListarSolicitudesArco {
  constructor(private readonly dependencias: DependenciasConsultaArco) {}

  async ejecutar(filtro: FiltroSolicitudesArco): Promise<ListadoSolicitudesArcoConPlazo> {
    const { unidadDeTrabajo, reloj, repositorio, calendario } = this.dependencias;
    const ahora = reloj.now();
    const listado = await unidadDeTrabajo.run(() => repositorio.listar(filtro, fechaEnPeru(ahora)));
    const plazoRestante = new PlazoRestante(calendario, ahora);
    const items: SolicitudArcoConPlazo[] = [];
    for (const solicitud of listado.items) items.push(await plazoRestante.de(solicitud));
    return { items, total: listado.total };
  }
}
