import type { TipoBloque } from '../../src/domain/bloques/tipo-bloque.js';

/** Un tipo de producto registrado desde fuera de cms, como lo haría un producto con el token TIPOS_BLOQUE. */
export const TIPO_BLOQUE_DE_PRUEBA: TipoBloque = {
  codigo: 'rest.carta',
  nombre: 'Carta',
  dinamico: true,
  esquema: { type: 'object', properties: { categoria: { type: 'string', title: 'Categoría' } }, additionalProperties: false },
  archivosDe: () => [],
};
