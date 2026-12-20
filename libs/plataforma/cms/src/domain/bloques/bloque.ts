import { BloqueInvalidoError, PaginaDemasiadoGrandeError } from '../errores.js';
import { exigirAncla, exigirAnclasUnicas } from './ancla.js';
import { exigirFondo, type FondoBloque } from './fondo.js';
import type { RegistroTiposBloque, TipoBloque } from './tipo-bloque.js';
import { TIPO_BLOQUE_SECUENCIA } from './tipo-secuencia.js';
import { DISPOSICION_LATERAL, TIPO_BLOQUE_GALERIA } from './tipos-estaticos.js';
import type { ValidadorContenido } from './validador-contenido.js';

/**
 * Un bloque de una versión de página, en el orden en que se muestra. `id` lo genera quien edita. `ancla` es opcional
 * y la pone el usuario (84d): es el `id` de la sección en el sitio y la usa la navegación del marco. `fondo` es opcional
 * (84e): sin él, el bloque usa el fondo de su tipo.
 */
export interface Bloque {
  id: string;
  tipo: string;
  contenido: Record<string, unknown>;
  ancla?: string;
  fondo?: FondoBloque;
}

export const BLOQUES_MAXIMOS = 30;
export const TAMANO_MAXIMO_VERSION_BYTES = 256 * 1024;
/** Cada secuencia carga hasta 7 imágenes y ocupa varios altos de pantalla (84c). */
export const SECUENCIAS_MAXIMAS_POR_PAGINA = 2;
/** La galería lateral avanza de lado mientras la sección queda fija: con menos imágenes no hay recorrido. */
export const IMAGENES_MINIMAS_GALERIA_LATERAL = 3;
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Valida la lista completa: no se guardan bloques a medias. Devuelve los bloques tipados.
 * Lanza `PaginaDemasiadoGrandeError` por cantidad o tamaño, y `BloqueInvalidoError` con el índice y el campo.
 */
export function validarBloques(bloques: unknown, registro: RegistroTiposBloque, validador: ValidadorContenido): Bloque[] {
  if (!Array.isArray(bloques)) throw new BloqueInvalidoError(0, 'bloques', 'debe ser una lista');
  exigirTamano(bloques);
  const idsVistos = new Set<string>();
  const validados = bloques.map((bloque, indice) => validarBloque(bloque, indice, idsVistos, registro, validador));
  exigirAnclasUnicas(validados);
  exigirTopeDeSecuencias(validados);
  exigirImagenesDeGaleriasLaterales(validados);
  return validados;
}

/** Anclas de bloques ya validados, en el orden de la página. */
export function anclasDeBloques(bloques: readonly Bloque[]): string[] {
  return bloques.flatMap((bloque) => (bloque.ancla === undefined ? [] : [bloque.ancla]));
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

function exigirTopeDeSecuencias(bloques: readonly Bloque[]): void {
  const indicesDeSecuencias = bloques.flatMap((bloque, indice) => (bloque.tipo === TIPO_BLOQUE_SECUENCIA.codigo ? [indice] : []));
  const indiceExcedente = indicesDeSecuencias[SECUENCIAS_MAXIMAS_POR_PAGINA];
  if (indiceExcedente === undefined) return;
  throw new BloqueInvalidoError(indiceExcedente, 'tipo', `admite como máximo ${SECUENCIAS_MAXIMAS_POR_PAGINA} secuencias por página`);
}

function exigirImagenesDeGaleriasLaterales(bloques: readonly Bloque[]): void {
  for (const [indice, bloque] of bloques.entries()) {
    if (bloque.tipo !== TIPO_BLOQUE_GALERIA.codigo) continue;
    const { disposicion, imagenes } = bloque.contenido as { disposicion?: string; imagenes: unknown[] };
    if (disposicion !== DISPOSICION_LATERAL || imagenes.length >= IMAGENES_MINIMAS_GALERIA_LATERAL) continue;
    throw new BloqueInvalidoError(
      indice,
      'contenido/imagenes',
      `con disposición lateral debe tener al menos ${IMAGENES_MINIMAS_GALERIA_LATERAL} imágenes`,
    );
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
  const ancla = exigirAncla(bloque['ancla'], indice);
  const fondo = exigirFondo(bloque['fondo'], indice);
  const contenido = bloque['contenido'];
  const problema = validador.validar(tipo.esquema, contenido);
  if (problema) throw new BloqueInvalidoError(indice, `contenido${problema.campo}`, problema.mensaje);
  return {
    id,
    tipo: tipo.codigo,
    contenido: contenido as Record<string, unknown>,
    ...(ancla === undefined ? {} : { ancla }),
    ...(fondo === undefined ? {} : { fondo }),
  };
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
