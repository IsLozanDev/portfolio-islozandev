import type { DomainError } from '@vitrina/plataforma/kernel';
import type { Avisar } from './dependencias-entrega.js';

/** `EVT_ESQUEMAS_ARRANQUE`: `aviso` es la salida de emergencia de un despliegue donde no corrió `eventos:registrar`. */
export const MODOS_ARRANQUE_ESQUEMAS = ['estricto', 'aviso'] as const;
export type ModoArranqueEsquemas = (typeof MODOS_ARRANQUE_ESQUEMAS)[number];
export const MODO_ARRANQUE_POR_DEFECTO: ModoArranqueEsquemas = 'estricto';

export interface PoliticaArranque {
  modo: ModoArranqueEsquemas;
  /** Registra el error con el que el proceso sigue en modo `aviso`. */
  avisar: Avisar;
}

/** En `estricto` el error detiene el arranque; en `aviso` queda en el log y el proceso sigue. */
export function detenerOAvisar({ modo, avisar }: PoliticaArranque, error: DomainError, datos: Record<string, unknown>): void {
  if (modo === 'estricto') throw error;
  avisar(error.message, { codigo: error.code, ...datos });
}
