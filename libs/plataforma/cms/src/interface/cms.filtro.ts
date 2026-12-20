import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ConflictError, DomainError, ForbiddenError, NotFoundError, ValidationError } from '@vitrina/plataforma/kernel';
import { BloqueInvalidoError, BusquedaLimitadaError, DireccionInvalidaError, GeocodificacionNoDisponibleError, MarcoInvalidoError } from '../domain/errores.js';

interface Respuesta {
  status(codigo: number): { json(cuerpo: unknown): unknown };
}

// Gana el primero que coincide: DIRECCION_INVALIDA va antes que ValidationError (84h la pide como 400, no 422).
const ESTADOS: ReadonlyArray<readonly [abstract new (...argumentos: never[]) => DomainError, number]> = [
  [DireccionInvalidaError, HttpStatus.BAD_REQUEST],
  [BusquedaLimitadaError, HttpStatus.TOO_MANY_REQUESTS],
  [GeocodificacionNoDisponibleError, HttpStatus.SERVICE_UNAVAILABLE],
  [ValidationError, HttpStatus.UNPROCESSABLE_ENTITY],
  [NotFoundError, HttpStatus.NOT_FOUND],
  [ConflictError, HttpStatus.CONFLICT],
  [ForbiddenError, HttpStatus.FORBIDDEN],
];

/**
 * Errores de dominio de /v1/cms como `{ codigo, mensaje }`, igual que rep, cat, per y fe. `BLOQUE_INVALIDO` suma
 * `indice` y `campo` para que el editor (84b) marque el bloque; `MARCO_INVALIDO`, `campo` para marcar el del formulario (84d).
 */
@Catch(DomainError)
export class CmsFiltro implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const estado = ESTADOS.find(([tipo]) => error instanceof tipo)?.[1] ?? HttpStatus.INTERNAL_SERVER_ERROR;
    host.switchToHttp().getResponse<Respuesta>().status(estado).json(cuerpoDe(error));
  }
}

function cuerpoDe(error: DomainError): Record<string, unknown> {
  const cuerpo = { codigo: error.code, mensaje: error.message };
  if (error instanceof BloqueInvalidoError) return { ...cuerpo, indice: error.indice, campo: error.campo };
  if (error instanceof MarcoInvalidoError) return { ...cuerpo, campo: error.campo };
  return cuerpo;
}
