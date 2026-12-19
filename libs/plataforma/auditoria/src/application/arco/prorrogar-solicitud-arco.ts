import type { PlazoArco } from '../../domain/arco/plazo-arco.js';
import { mensajeDeProrroga } from '../../domain/arco/respuesta-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { CalendarioArco } from '../ports/dependencias-externas-arco.port.js';
import { atenderSolicitudArco, avisarAlTitular, type DependenciasAtencionConCorreo, type SolicitudEnVersion } from './atender-solicitud-arco.js';
import { ACCIONES_ARCO } from './auditoria-arco.js';
import { plazoEnDiasHabiles } from './plazo-en-dias-habiles.js';

export interface DependenciasProrroga extends DependenciasAtencionConCorreo {
  calendario: CalendarioArco;
}

export interface ProrrogaPedida extends SolicitudEnVersion {
  justificacion: string;
}

/**
 * TR-RN-029: prórroga única de una solicitud abierta y no vencida. Suma otra vez el plazo original en días hábiles
 * desde el vencimiento, con las alertas de 50 % y 80 % sobre ese tramo, y le escribe al titular el nuevo vencimiento.
 */
export class ProrrogarSolicitudArco {
  constructor(private readonly dependencias: DependenciasProrroga) {}

  ejecutar({ justificacion, ...pedido }: ProrrogaPedida): Promise<SolicitudArco> {
    return atenderSolicitudArco(this.dependencias, pedido, ACCIONES_ARCO.prorrogar, async (solicitud, ahora) => {
      const venceOriginalEn = solicitud.datos.plazo.venceEn;
      solicitud.prorrogar(justificacion, await this.plazoProrrogado(solicitud.datos.plazo), ahora);
      await avisarAlTitular(this.dependencias, solicitud, mensajeDeProrroga(solicitud, venceOriginalEn));
    });
  }

  /** El tramo de prórroga empieza el día siguiente al vencimiento y dura lo mismo que el plazo original. */
  private plazoProrrogado({ diasHabiles, venceEn }: PlazoArco): Promise<PlazoArco> {
    return plazoEnDiasHabiles(this.dependencias.calendario, venceEn, diasHabiles);
  }
}
