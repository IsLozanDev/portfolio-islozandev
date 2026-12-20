import type { IncidenteListado } from '../models/incidente';

/**
 * Abiertos primero, del que vence antes al que vence después; luego los borradores, que no tienen plazo, del más
 * antiguo al más reciente.
 */
export function ordenarActivos(incidentes: readonly IncidenteListado[]): IncidenteListado[] {
  return [...incidentes].sort(compararActivos);
}

function compararActivos(primero: IncidenteListado, segundo: IncidenteListado): number {
  if (primero.venceEn && segundo.venceEn) return primero.venceEn.getTime() - segundo.venceEn.getTime();
  if (primero.venceEn) return -1;
  if (segundo.venceEn) return 1;
  return primero.creadoEn.getTime() - segundo.creadoEn.getTime();
}
