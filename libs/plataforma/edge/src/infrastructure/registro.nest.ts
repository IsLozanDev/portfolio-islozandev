import { Logger } from '@nestjs/common';
import type { RegistroEdge } from '../application/ports/registro-edge.js';

export class RegistroEdgeNest implements RegistroEdge {
  private readonly logger = new Logger('Edge');

  info(evento: string, datos: Record<string, unknown>): void {
    this.logger.log({ evento, ...datos });
  }

  /** Del error solo sale el nombre: el mensaje puede traer la URL de Redis o los parámetros de una consulta. */
  aviso(evento: string, datos: Record<string, unknown>, error?: unknown): void {
    this.logger.warn({ evento, ...datos, ...(error === undefined ? {} : { error: nombreDeError(error) }) });
  }
}

function nombreDeError(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
