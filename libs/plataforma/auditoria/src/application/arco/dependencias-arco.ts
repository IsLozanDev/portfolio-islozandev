import type { Clock, EventPublisher, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { SolicitudArcoNoEncontradaError } from '../../domain/arco/errores-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { AuditoriaPort } from '../ports/auditoria.port.js';
import type { RepositorioSolicitudesArco } from '../ports/solicitudes-arco.port.js';

/** Lo que usan los casos de uso de las solicitudes ARCO (spec 64). */
export interface DependenciasArco {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  eventos: EventPublisher;
  auditoria: AuditoriaPort;
  repositorio: RepositorioSolicitudesArco;
}

export async function solicitudExistente(repositorio: RepositorioSolicitudesArco, id: string): Promise<SolicitudArco> {
  const solicitud = await repositorio.porId(id);
  if (!solicitud) throw new SolicitudArcoNoEncontradaError();
  return solicitud;
}

/** En la transacción del caso de uso: el outbox y la solicitud se confirman juntos (regla 4). */
export async function publicarEventos(eventos: EventPublisher, solicitud: SolicitudArco): Promise<void> {
  for (const evento of solicitud.pullEvents()) await eventos.publish(evento);
}
