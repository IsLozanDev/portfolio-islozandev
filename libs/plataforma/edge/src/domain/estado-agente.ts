export const ESTADOS_AGENTE = ['EN_LINEA', 'FUERA_DE_LINEA', 'REVOCADO', 'SIN_DATOS'] as const;
export type EstadoAgente = (typeof ESTADOS_AGENTE)[number];

/** `null`: no se pudo consultar la presencia. */
export type AgentesPresentes = ReadonlySet<string> | null;

/** El estado no se guarda: sale de la revocación y de la presencia en Redis. */
export function estadoDeAgente(agente: { id: string; revocadoEn: Date | null }, presentes: AgentesPresentes): EstadoAgente {
  if (agente.revocadoEn) return 'REVOCADO';
  if (!presentes) return 'SIN_DATOS';
  return presentes.has(agente.id) ? 'EN_LINEA' : 'FUERA_DE_LINEA';
}
