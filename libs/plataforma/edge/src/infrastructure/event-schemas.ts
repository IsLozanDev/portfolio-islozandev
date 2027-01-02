import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { LONGITUDES_AGENTE_EDGE } from '@vitrina/shared/contracts';
import { EVENTOS_EDGE, VERSION_ESQUEMA_EDGE } from '../domain/eventos-edge.js';

// Ajv en modo estricto: sin `format` (mismo criterio que arc, cms y org).
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const versionAgente = { type: 'string', minLength: 1, maxLength: LONGITUDES_AGENTE_EDGE.versionAgente };

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/** Esquemas de los eventos de TR-EDGE: solo ids y versión, sin el nombre del equipo. */
export const DECLARACIONES_EDGE: readonly DeclaracionEvento[] = [
  declararEventoPlataforma(EVENTOS_EDGE.agenteEnrolado, VERSION_ESQUEMA_EDGE, objeto({ agente_id: uuid, sucursal_id: uuid, version_agente: versionAgente })),
  declararEventoPlataforma(EVENTOS_EDGE.agenteRevocado, VERSION_ESQUEMA_EDGE, objeto({ agente_id: uuid, sucursal_id: uuid })),
];

export function registrarEsquemasEdge(validador: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validador, DECLARACIONES_EDGE);
}
