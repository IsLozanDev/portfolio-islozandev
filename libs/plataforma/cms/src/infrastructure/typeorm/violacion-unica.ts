import { QueryFailedError } from 'typeorm';

const VIOLACION_UNICA = '23505';

/** Nombre de la restricción única violada, o `null` si el error es otro. */
export function restriccionUnicaViolada(error: unknown): string | null {
  if (!(error instanceof QueryFailedError)) return null;
  const errorDelDriver = error.driverError as { code?: string; constraint?: string } | undefined;
  return errorDelDriver?.code === VIOLACION_UNICA ? (errorDelDriver.constraint ?? null) : null;
}

/** Ejecuta la escritura y traduce la violación de una restricción única conocida al error de dominio. */
export async function traducirViolacionUnica(escritura: () => Promise<unknown>, errores: Readonly<Record<string, () => Error>>): Promise<void> {
  try {
    await escritura();
  } catch (error) {
    const restriccion = restriccionUnicaViolada(error);
    const traducir = restriccion ? errores[restriccion] : undefined;
    throw traducir ? traducir() : error;
  }
}
