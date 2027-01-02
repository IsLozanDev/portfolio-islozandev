import { QueryFailedError } from 'typeorm';

const VIOLACION_UNICA = '23505';

/** Ejecuta la escritura y traduce la violación de esa restricción única al error dado. */
export async function traducirViolacionUnica(escritura: () => Promise<unknown>, restriccion: string, crearError: () => Error): Promise<void> {
  try {
    await escritura();
  } catch (error) {
    throw esViolacionDe(error, restriccion) ? crearError() : error;
  }
}

function esViolacionDe(error: unknown, restriccion: string): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const errorDelDriver = error.driverError as { code?: string; constraint?: string } | undefined;
  return errorDelDriver?.code === VIOLACION_UNICA && errorDelDriver.constraint === restriccion;
}
