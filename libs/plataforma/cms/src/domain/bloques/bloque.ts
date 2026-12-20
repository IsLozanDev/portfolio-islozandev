import { BloqueInvalidoError, PaginaDemasiadoGrandeError } from '../errores.js';
import type { RegistroTiposBloque, TipoBloque } from './tipo-bloque.js';
import type { ValidadorContenido } from './validador-contenido.js';

/** Un bloque de una versión de página, en el orden en que se muestra. `id` lo genera quien edita. */
export interface Bloque {
  id: string;
  tipo: string;
  contenido: Record<string, unknown>;
}

export const BLOQUES_MAXIMOS = 30;
export const TAMANO_MAXIMO_VERSION_BYTES = 256 * 1024;
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Valida la lista completa: no se guardan bloques a medias. Devuelve los bloques tipados.
 * Lanza `PaginaDemasiadoGrandeError` por cantidad o tamaño, y `BloqueInvalidoError` con el índice y el campo.
 */
export function validarBloques(bloques: unknown, registro: RegistroTiposBloque, validador: ValidadorContenido): Bloque[] {
  if (!Array.isArray(bloques)) throw new BloqueInvalidoError(0, 'bloques', 'debe ser una lista');
  exigirTamano(bloques);
  const idsVistos = new Set<string>();
  return bloques.map((bloque, indice) => validarBloque(bloque, indice, idsVistos, registro, validador));
}

/** Ids de ARC de las imágenes de bloques ya validados. */
export function archivosDeBloques(bloques: readonly Bloque[], registro: RegistroTiposBloque): string[] {
  return bloques.flatMap((bloque) => registro.porCodigo(bloque.tipo)?.archivosDe(bloque.contenido) ?? []);
}

function exigirTamano(bloques: unknown[]): void {
  if (bloques.length > BLOQUES_MAXIMOS) throw new PaginaDemasiadoGrandeError(`admite como máximo ${BLOQUES_MAXIMOS} bloques`);
  const bytes = new TextEncoder().encode(JSON.stringify(bloques)).length;
  if (bytes > TAMANO_MAXIMO_VERSION_BYTES) {
    throw new PaginaDemasiadoGrandeError(`admite como máximo ${TAMANO_MAXIMO_VERSION_BYTES / 1024} KB de contenido`);
  }
}

function validarBloque(
  bloque: unknown,
  indice: number,
  idsVistos: Set<string>,
  registro: RegistroTiposBloque,
  validador: ValidadorContenido,
): Bloque {
  if (!esObjeto(bloque)) throw new BloqueInvalidoError(indice, 'bloque', 'debe ser un objeto { id, tipo, contenido }');
  const id = exigirId(bloque['id'], indice, idsVistos);
  const tipo = exigirTipo(bloque['tipo'], indice, registro);
  const contenido = bloque['contenido'];
  const problema = validador.validar(tipo.esquema, contenido);
  if (problema) throw new BloqueInvalidoError(indice, `contenido${problema.campo}`, problema.mensaje);
  return { id, tipo: tipo.codigo, contenido: contenido as Record<string, unknown> };
}

function exigirId(id: unknown, indice: number, idsVistos: Set<string>): string {
  if (typeof id !== 'string' || !FORMATO_UUID.test(id)) throw new BloqueInvalidoError(indice, 'id', 'debe ser un uuid');
  const normalizado = id.toLowerCase();
  if (idsVistos.has(normalizado)) throw new BloqueInvalidoError(indice, 'id', 'está repetido en la página');
  idsVistos.add(normalizado);
  return normalizado;
}

function exigirTipo(codigo: unknown, indice: number, registro: RegistroTiposBloque): TipoBloque {
  const tipo = typeof codigo === 'string' ? registro.porCodigo(codigo) : undefined;
  if (!tipo) throw new BloqueInvalidoError(indice, 'tipo', `tipo de bloque desconocido: ${String(codigo)}`);
  return tipo;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}
