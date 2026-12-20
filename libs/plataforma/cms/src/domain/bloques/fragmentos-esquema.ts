import type { EsquemaBloque } from './tipo-bloque.js';

const FORMATO_UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
/** Markdown sin HTML: un `<` seguido de letra, `/` o `!` abriría una etiqueta o un comentario. `2 < 3` pasa. */
const FORMATO_SIN_HTML = '^(?![\\s\\S]*<[A-Za-z/!])[\\s\\S]*$';
/** Ruta relativa del sitio (no `//host`), `https://`, `mailto:` o `tel:`. */
const FORMATO_ENLACE = '^(?:/(?!/)\\S*|https://\\S+|mailto:\\S+|tel:[+0-9() -]+)$';
const ENLACE_LONGITUD_MAXIMA = 2000;
const ALT_LONGITUD_MAXIMA = 160;

export const texto = (minimo: number, maximo: number) => ({ type: 'string', minLength: minimo, maxLength: maximo });
export const textoOpcional = (maximo: number) => ({ type: 'string', maxLength: maximo });
export const markdown = (maximo: number) => ({ type: 'string', minLength: 1, maxLength: maximo, pattern: FORMATO_SIN_HTML });
export const enlace = { type: 'string', minLength: 1, maxLength: ENLACE_LONGITUD_MAXIMA, pattern: FORMATO_ENLACE };
export const numeroEntre = (minimo: number, maximo: number) => ({ type: 'number', minimum: minimo, maximum: maximo });
export const unoDe = (valores: readonly string[]) => ({ type: 'string', enum: [...valores] });

export function objeto(properties: Record<string, object>, required: string[] = []): EsquemaBloque {
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}), additionalProperties: false };
}

export const lista = (items: object, maximo: number, minimo = 1) => ({ type: 'array', minItems: minimo, maxItems: maximo, items });

/** Imagen de ARC con texto alternativo obligatorio (TR-RNF-019). */
export const imagen = (extras: Record<string, object> = {}) =>
  objeto({ archivo_id: { type: 'string', pattern: FORMATO_UUID }, alt: texto(1, ALT_LONGITUD_MAXIMA), ...extras }, ['archivo_id', 'alt']);

export const accion = objeto({ texto: texto(1, 40), enlace }, ['texto', 'enlace']);

export type Contenido = Record<string, unknown>;
type ConImagen = { archivo_id: string } | undefined;

export const idDe = (imagenOpcional: unknown): string[] => {
  const archivoId = (imagenOpcional as ConImagen)?.archivo_id;
  return archivoId ? [archivoId] : [];
};
export const sinArchivos = (): string[] => [];
