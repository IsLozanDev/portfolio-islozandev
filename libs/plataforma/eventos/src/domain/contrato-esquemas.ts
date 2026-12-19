import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { claveDeclaracion, decidirRegistro, describirRechazo, esRechazo, mismaDeclaracion } from './registro-esquemas.js';

export const PROBLEMAS_CONTRATO = {
  /** La versión declarada no está en la instantánea: falta correr `eventos:instantanea`. */
  sinPublicar: 'SIN_PUBLICAR',
  /** La versión ya publicada cambió en el código: una versión publicada es inmutable. */
  difiere: 'DIFIERE',
} as const;

/**
 * Prueba de contrato de TR-RNF-117: lo que el código declara contra las versiones ya publicadas. Devuelve un texto
 * por problema: una versión publicada que cambió, una declarada que no se publicó, o una que rompe compatibilidad
 * (o deja un hueco) frente a las publicadas anteriores de su tipo.
 */
export function verificarContrato(declaraciones: readonly DeclaracionEvento[], publicadas: readonly DeclaracionEvento[]): string[] {
  return declaraciones.flatMap((declaracion) => {
    const delTipo = publicadas.filter(({ tipo }) => tipo === declaracion.tipo);
    const publicada = delTipo.find(({ version }) => version === declaracion.version);
    const frenteAAnteriores = decidirRegistro(declaracion, delTipo.filter(({ version }) => version < declaracion.version));
    return [...problemaDePublicacion(declaracion, publicada), ...(esRechazo(frenteAAnteriores) ? [describirRechazo(frenteAAnteriores)] : [])];
  });
}

function problemaDePublicacion(declaracion: DeclaracionEvento, publicada: DeclaracionEvento | undefined): string[] {
  const clave = claveDeclaracion(declaracion);
  if (!publicada) return [`${clave} ${PROBLEMAS_CONTRATO.sinPublicar}`];
  return mismaDeclaracion(publicada, declaracion) ? [] : [`${clave} ${PROBLEMAS_CONTRATO.difiere}`];
}
