import type { EsquemaBloque, TipoBloque } from './tipo-bloque.js';

const FORMATO_UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
/** Markdown sin HTML: un `<` seguido de letra, `/` o `!` abriría una etiqueta o un comentario. `2 < 3` pasa. */
const FORMATO_SIN_HTML = '^(?![\\s\\S]*<[A-Za-z/!])[\\s\\S]*$';
/** Ruta relativa del sitio (no `//host`), `https://`, `mailto:` o `tel:`. */
const FORMATO_ENLACE = '^(?:/(?!/)\\S*|https://\\S+|mailto:\\S+|tel:[+0-9() -]+)$';
const ENLACE_LONGITUD_MAXIMA = 2000;
const ALT_LONGITUD_MAXIMA = 160;
const ITEMS_MAXIMOS = 12;
const IMAGENES_MAXIMAS_GALERIA = 24;

export const texto = (minimo: number, maximo: number) => ({ type: 'string', minLength: minimo, maxLength: maximo });
export const textoOpcional = (maximo: number) => ({ type: 'string', maxLength: maximo });
const markdown = (maximo: number) => ({ type: 'string', minLength: 1, maxLength: maximo, pattern: FORMATO_SIN_HTML });
const enlace = { type: 'string', minLength: 1, maxLength: ENLACE_LONGITUD_MAXIMA, pattern: FORMATO_ENLACE };
const numeroEntre = (minimo: number, maximo: number) => ({ type: 'number', minimum: minimo, maximum: maximo });

export function objeto(properties: Record<string, object>, required: string[] = []): EsquemaBloque {
  return { type: 'object', properties, ...(required.length > 0 ? { required } : {}), additionalProperties: false };
}

const lista = (items: object, maximo: number) => ({ type: 'array', minItems: 1, maxItems: maximo, items });

/** Imagen de ARC con texto alternativo obligatorio (TR-RNF-019). */
const imagen = (extras: Record<string, object> = {}) =>
  objeto({ archivo_id: { type: 'string', pattern: FORMATO_UUID }, alt: texto(1, ALT_LONGITUD_MAXIMA), ...extras }, ['archivo_id', 'alt']);

const accion = objeto({ texto: texto(1, 40), enlace }, ['texto', 'enlace']);

type Contenido = Record<string, unknown>;
type ConImagen = { archivo_id: string } | undefined;

const idDe = (imagenOpcional: unknown): string[] => {
  const archivoId = (imagenOpcional as ConImagen)?.archivo_id;
  return archivoId ? [archivoId] : [];
};
const sinArchivos = (): string[] => [];

const HERO: TipoBloque = {
  codigo: 'hero',
  nombre: 'Portada',
  dinamico: false,
  esquema: objeto({ titulo: texto(1, 120), subtitulo: textoOpcional(200), imagen: imagen(), accion }, ['titulo']),
  archivosDe: (contenido: Contenido) => idDe(contenido['imagen']),
};

const TEXTO: TipoBloque = {
  codigo: 'texto',
  nombre: 'Texto',
  dinamico: false,
  esquema: objeto({ titulo: textoOpcional(120), cuerpo: markdown(10_000) }, ['cuerpo']),
  archivosDe: sinArchivos,
};

const GALERIA: TipoBloque = {
  codigo: 'galeria',
  nombre: 'Galería',
  dinamico: false,
  esquema: objeto(
    { titulo: textoOpcional(120), imagenes: lista(imagen({ leyenda: textoOpcional(160) }), IMAGENES_MAXIMAS_GALERIA) },
    ['imagenes'],
  ),
  archivosDe: (contenido: Contenido) => (contenido['imagenes'] as unknown[]).flatMap(idDe),
};

const SERVICIOS: TipoBloque = {
  codigo: 'servicios',
  nombre: 'Servicios',
  dinamico: false,
  esquema: objeto(
    {
      titulo: textoOpcional(120),
      items: lista(objeto({ nombre: texto(1, 80), descripcion: textoOpcional(300), precio: textoOpcional(40) }, ['nombre']), ITEMS_MAXIMOS),
    },
    ['items'],
  ),
  archivosDe: sinArchivos,
};

const TESTIMONIOS: TipoBloque = {
  codigo: 'testimonios',
  nombre: 'Testimonios',
  dinamico: false,
  esquema: objeto(
    {
      titulo: textoOpcional(120),
      items: lista(
        objeto({ autor: texto(1, 80), cargo: textoOpcional(80), cita: texto(1, 500), foto: imagen() }, ['autor', 'cita']),
        ITEMS_MAXIMOS,
      ),
    },
    ['items'],
  ),
  archivosDe: (contenido: Contenido) => (contenido['items'] as Contenido[]).flatMap((item) => idDe(item['foto'])),
};

const MAPA: TipoBloque = {
  codigo: 'mapa',
  nombre: 'Mapa',
  dinamico: false,
  esquema: objeto(
    {
      titulo: textoOpcional(120),
      direccion: texto(1, 200),
      latitud: numeroEntre(-90, 90),
      longitud: numeroEntre(-180, 180),
      zoom: { type: 'integer', minimum: 1, maximum: 20 },
    },
    ['direccion', 'latitud', 'longitud', 'zoom'],
  ),
  archivosDe: sinArchivos,
};

const LLAMADA_ACCION: TipoBloque = {
  codigo: 'llamada_accion',
  nombre: 'Llamada a la acción',
  dinamico: false,
  esquema: objeto({ titulo: texto(1, 120), texto: textoOpcional(300), accion }, ['titulo', 'accion']),
  archivosDe: sinArchivos,
};

export const TIPOS_BLOQUE_ESTATICOS: readonly TipoBloque[] = [HERO, TEXTO, GALERIA, SERVICIOS, TESTIMONIOS, MAPA, LLAMADA_ACCION];
