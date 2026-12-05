import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { DomainError, ForbiddenError, NotFoundError } from '@vitrina/plataforma/kernel';
import { FiltroInvalidoError, ReporteDemasiadoGrandeError } from '../domain/errores.js';

interface Respuesta {
  status(codigo: number): { json(cuerpo: unknown): unknown };
}

// Los específicos van antes que su clase base: gana el primero que coincide.
const ESTADOS: ReadonlyArray<readonly [abstract new (...argumentos: never[]) => DomainError, number]> = [
  [FiltroInvalidoError, HttpStatus.UNPROCESSABLE_ENTITY],
  [ReporteDemasiadoGrandeError, HttpStatus.UNPROCESSABLE_ENTITY],
  [NotFoundError, HttpStatus.NOT_FOUND],
  [ForbiddenError, HttpStatus.FORBIDDEN],
];

/** Errores de dominio de /v1/rep como `{ codigo, mensaje }`; FILTRO_INVALIDO agrega el nombre del filtro. */
@Catch(DomainError)
export class ReportesFiltro implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const estado = ESTADOS.find(([tipo]) => error instanceof tipo)?.[1] ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const cuerpo = { codigo: error.code, mensaje: error.message, ...(error instanceof FiltroInvalidoError ? { filtro: error.filtro } : {}) };
    host.switchToHttp().getResponse<Respuesta>().status(estado).json(cuerpo);
  }
}
