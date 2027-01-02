import type { ErrorCanalEdge } from '@vitrina/shared/contracts';
import type { Registro } from '../registro.js';
import type { FinConexion } from './abrir-canal.js';
import { esperaReconexion } from './espera-reconexion.js';

/** Suspendido o con otro protocolo: no se arregla en segundos. */
export const ESPERA_LARGA_MS = 300_000;
/** Una conexión que duró menos cuenta como intento fallido: dos copias del mismo agente se cortarían sin pausa. */
export const CONEXION_ESTABLE_MS = 60_000;
const MILISEGUNDOS_POR_SEGUNDO = 1000;

const EVENTOS = {
  relojCorregido: 'agente.reloj.corregido',
  reintento: 'agente.reintento',
  revocado: 'agente.revocado',
} as const;

export interface DependenciasConexion {
  /** Un intento completo, con el token firmado a esa hora. */
  intentar(ahoraMs: number): Promise<FinConexion>;
  esperar(milisegundos: number): Promise<void>;
  ahora(): number;
  registro: Registro;
  cierre: AbortSignal;
}

/** Mantiene el canal abierto. Solo termina si el agente está revocado o si se pide cerrar. */
export async function mantenerConexion({ intentar, esperar, ahora, registro, cierre }: DependenciasConexion): Promise<void> {
  let desfaseMs = 0;
  let relojRecienCorregido = false;
  let intentosFallidos = 0;

  while (!cierre.aborted) {
    const fin = await intentar(ahora() + desfaseMs);
    if (cierre.aborted) return;
    if (esRechazo(fin, 'AGENTE_REVOCADO')) {
      registro.aviso(EVENTOS.revocado);
      return;
    }

    const horaServidor = fin.tipo === 'RECHAZADO' ? fin.rechazo.hora_servidor : undefined;
    if (horaServidor && !relojRecienCorregido) {
      desfaseMs = Date.parse(horaServidor) - ahora();
      relojRecienCorregido = true;
      registro.aviso(EVENTOS.relojCorregido, { desfase_s: Math.round(desfaseMs / MILISEGUNDOS_POR_SEGUNDO) });
      continue;
    }
    relojRecienCorregido = false;

    intentosFallidos = fin.tipo === 'CORTADO' && fin.duracionMs >= CONEXION_ESTABLE_MS ? 1 : intentosFallidos + 1;
    const esperaMs = esperaTras(fin, intentosFallidos);
    registro.aviso(EVENTOS.reintento, { motivo: motivoDe(fin), espera_ms: esperaMs });
    await esperar(esperaMs);
  }
}

function esperaTras(fin: FinConexion, intentosFallidos: number): number {
  if (esRechazo(fin, 'AGENTE_SUSPENDIDO') || esRechazo(fin, 'PROTOCOLO_NO_SOPORTADO')) return ESPERA_LARGA_MS;
  return esperaReconexion(intentosFallidos);
}

function esRechazo(fin: FinConexion, codigo: ErrorCanalEdge): boolean {
  return fin.tipo === 'RECHAZADO' && fin.rechazo.codigo === codigo;
}

function motivoDe(fin: FinConexion): string {
  return fin.tipo === 'RECHAZADO' ? fin.rechazo.codigo : fin.motivo;
}
