export const AGREGADO_AGENTE = 'edge_agente';
export const VERSION_ESQUEMA_EDGE = 1;

/** Eventos de TR-EDGE en el outbox. Sin el nombre del equipo: puede contener el de una persona (TR-RNF-026). */
export const EVENTOS_EDGE = {
  agenteEnrolado: 'edge.agente.enrolado',
  agenteRevocado: 'edge.agente.revocado',
} as const;

export interface AgenteEnrolado {
  agente_id: string;
  sucursal_id: string;
  version_agente: string;
}

export interface AgenteRevocado {
  agente_id: string;
  sucursal_id: string;
}
