import type { Clock, EventPublisher, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { IncidenteNoEncontradoError } from '../../domain/incidente/errores-incidente.js';
import type { Incidente } from '../../domain/incidente/incidente.js';
import type { AuditoriaPort } from '../ports/auditoria.port.js';
import type { RepositorioIncidentes } from '../ports/repositorio-incidentes.port.js';
import type { VerificadorOperador } from '../ports/verificador-operador.port.js';

/** Log estructurado: solo ids, código, estado o el nombre del error (TR-RNF-026). */
export type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/** Lo que usan los casos de uso de la consola de incidentes (spec 63). */
export interface DependenciasIncidentes {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  eventos: EventPublisher;
  auditoria: AuditoriaPort;
  verificador: VerificadorOperador;
  repositorio: RepositorioIncidentes;
}

export async function incidenteExistente(repositorio: RepositorioIncidentes, id: string): Promise<Incidente> {
  const incidente = await repositorio.porId(id);
  if (!incidente) throw new IncidenteNoEncontradoError();
  return incidente;
}

/** En la transacción del caso de uso: el outbox y el agregado se confirman juntos (regla 4). */
export async function publicarEventos(eventos: EventPublisher, incidente: Incidente): Promise<void> {
  for (const evento of incidente.pullEvents()) await eventos.publish(evento);
}
