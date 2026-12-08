import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import { PLANTILLA_CONSTANCIA_ARCO, variablesConstanciaArco } from '../../domain/arco/constancia-arco.js';
import type { Registrar } from '../incidentes/dependencias-incidentes.js';
import type { CorreoTitularArco } from '../ports/correo-titular-arco.port.js';
import type { RepositorioSolicitudesArco } from '../ports/solicitudes-arco.port.js';

export const EVENTOS_LOG_CONSTANCIA = {
  sinCorreo: 'aud.arco.constancia_sin_correo',
  sinSolicitud: 'aud.arco.constancia_sin_solicitud',
} as const;

export interface DependenciasConstanciaArco {
  unidadDeTrabajo: UnitOfWork;
  repositorio: Pick<RepositorioSolicitudesArco, 'porId'>;
  correo: CorreoTitularArco;
  informar: Registrar;
}

/** Lo que la constancia usa de `arco.solicitado`: el tenant ya está en el contexto (lo arma el relay). */
export interface SolicitudArcoEntregada {
  eventId: string;
  solicitudId: string;
}

/**
 * Constancia por correo al titular (spec 64, sin PDF), solo si la solicitud tiene correo. La clave es el `event_id`:
 * el mismo evento entregado dos veces deja un solo mensaje. Los logs llevan ids, nunca el correo (TR-RNF-026).
 */
export class EnviarConstanciaArco {
  constructor(private readonly dependencias: DependenciasConstanciaArco) {}

  ejecutar(evento: SolicitudArcoEntregada): Promise<void> {
    return this.dependencias.unidadDeTrabajo.run(() => this.enviar(evento));
  }

  private async enviar({ eventId, solicitudId }: SolicitudArcoEntregada): Promise<void> {
    const { repositorio, correo, informar } = this.dependencias;
    const solicitud = await repositorio.porId(solicitudId);
    if (!solicitud) return informar(EVENTOS_LOG_CONSTANCIA.sinSolicitud, { event_id: eventId, solicitud_id: solicitudId });
    const destino = solicitud.datos.titular.correo;
    if (!destino) return informar(EVENTOS_LOG_CONSTANCIA.sinCorreo, { event_id: eventId, solicitud_id: solicitudId });
    await correo.enviar({ plantilla: PLANTILLA_CONSTANCIA_ARCO, correo: destino, variables: variablesConstanciaArco(solicitud), claveIdempotencia: eventId });
  }
}
