import type { Agente, CodigoActivacion } from '../models/agente';

const MILISEGUNDOS_POR_SEGUNDO = 1000;
const SEGUNDOS_POR_MINUTO = 60;

/** Un código generado en esta pantalla y los agentes que ya había: uno que no estaba lo usó. */
export interface CodigoAbierto extends CodigoActivacion {
  sucursalId: string;
  agentesPrevios: ReadonlySet<string>;
}

export function agenteEnroladoCon(codigo: CodigoAbierto, agentes: readonly Agente[]): Agente | null {
  return agentes.find((agente) => !codigo.agentesPrevios.has(agente.id)) ?? null;
}

export function segundosRestantes(codigo: CodigoActivacion, ahora: Date): number {
  return Math.max(0, Math.ceil((codigo.venceEn.getTime() - ahora.getTime()) / MILISEGUNDOS_POR_SEGUNDO));
}

/** «29:05». */
export function formatearRestante(segundos: number): string {
  const resto = String(segundos % SEGUNDOS_POR_MINUTO).padStart(2, '0');
  return `${Math.floor(segundos / SEGUNDOS_POR_MINUTO)}:${resto}`;
}
