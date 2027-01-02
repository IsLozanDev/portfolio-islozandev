import { hostname, release, version } from 'node:os';
import { LONGITUDES_AGENTE_EDGE } from '@vitrina/shared/contracts';

/** La pone esbuild al empaquetar, desde paquete/versiones.json. */
declare const VERSION_EMPAQUETADA: string | undefined;
const VERSION_SIN_EMPAQUETAR = '0.0.0-dev';

export const VERSION_AGENTE = typeof VERSION_EMPAQUETADA === 'undefined' ? VERSION_SIN_EMPAQUETAR : VERSION_EMPAQUETADA;

export function nombreDeEquipo(nombreElegido?: string): string {
  return (nombreElegido?.trim() || hostname()).slice(0, LONGITUDES_AGENTE_EDGE.nombreEquipo);
}

export function sistemaOperativo(): string {
  return `${version()} ${release()}`.slice(0, LONGITUDES_AGENTE_EDGE.sistemaOperativo);
}
