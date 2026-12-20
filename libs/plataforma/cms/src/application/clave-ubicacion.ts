import { createHash } from 'node:crypto';

const PREFIJO_CLAVE = 'cms:geo:v1';
const ESPACIOS_REPETIDOS = /\s+/g;
const LARGO_HASH_EN_LOGS = 8;

/** NFC, minúsculas, sin espacios al borde ni repetidos: la misma dirección escrita distinto cae en la misma clave. */
export function normalizarDireccion(direccion: string): string {
  return direccion.normalize('NFC').toLowerCase().trim().replace(ESPACIOS_REPETIDOS, ' ');
}

export function hashDireccion(direccion: string): string {
  return createHash('sha256').update(normalizarDireccion(direccion)).digest('hex');
}

/** `cms:geo:v1:{pais}:{sha256}`: la clave no guarda el texto de la dirección (RNF-026). */
export function claveUbicacion(pais: string, direccion: string): string {
  return `${PREFIJO_CLAVE}:${pais}:${hashDireccion(direccion)}`;
}

/** Lo único de la dirección que va a los logs. */
export function hashCortoDireccion(direccion: string): string {
  return hashDireccion(direccion).slice(0, LARGO_HASH_EN_LOGS);
}
