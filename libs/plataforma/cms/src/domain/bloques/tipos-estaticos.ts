import {
  type Contenido,
  accion,
  idDe,
  imagen,
  lista,
  markdown,
  numeroEntre,
  objeto,
  sinArchivos,
  texto,
  textoOpcional,
  unoDe,
} from './fragmentos-esquema.js';
import { TIPO_BLOQUE_CINTA } from './tipo-cinta.js';
import type { TipoBloque } from './tipo-bloque.js';
import { TIPO_BLOQUE_SECUENCIA } from './tipo-secuencia.js';

const ITEMS_MAXIMOS = 12;
const IMAGENES_MAXIMAS_GALERIA = 24;

/** Animación opcional de un bloque (84c). Ausente equivale a `ninguna`: las páginas guardadas no cambian. */
export const ANIMACIONES_HERO = ['ninguna', 'parallax'] as const;
export const ANIMACIONES_APARECER = ['ninguna', 'aparecer'] as const;
export const DISPOSICIONES_GALERIA = ['rejilla', 'lateral'] as const;
export const DISPOSICION_LATERAL: (typeof DISPOSICIONES_GALERIA)[number] = 'lateral';

const animacionAparecer = unoDe(ANIMACIONES_APARECER);

const HERO: TipoBloque = {
  codigo: 'hero',
  nombre: 'Portada',
  dinamico: false,
  esquema: objeto(
    { titulo: texto(1, 120), subtitulo: textoOpcional(200), imagen: imagen(), accion, animacion: unoDe(ANIMACIONES_HERO) },
    ['titulo'],
  ),
  archivosDe: (contenido: Contenido) => idDe(contenido['imagen']),
};

const TEXTO: TipoBloque = {
  codigo: 'texto',
  nombre: 'Texto',
  dinamico: false,
  esquema: objeto({ titulo: textoOpcional(120), cuerpo: markdown(10_000), animacion: animacionAparecer }, ['cuerpo']),
  archivosDe: sinArchivos,
};

export const TIPO_BLOQUE_GALERIA: TipoBloque = {
  codigo: 'galeria',
  nombre: 'Galería',
  dinamico: false,
  esquema: objeto(
    {
      titulo: textoOpcional(120),
      imagenes: lista(imagen({ leyenda: textoOpcional(160) }), IMAGENES_MAXIMAS_GALERIA),
      disposicion: unoDe(DISPOSICIONES_GALERIA),
      animacion: animacionAparecer,
    },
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
      animacion: animacionAparecer,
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
      animacion: animacionAparecer,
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
      animacion: animacionAparecer,
    },
    ['direccion', 'latitud', 'longitud', 'zoom'],
  ),
  archivosDe: sinArchivos,
};

const LLAMADA_ACCION: TipoBloque = {
  codigo: 'llamada_accion',
  nombre: 'Llamada a la acción',
  dinamico: false,
  esquema: objeto({ titulo: texto(1, 120), texto: textoOpcional(300), accion, animacion: animacionAparecer }, ['titulo', 'accion']),
  archivosDe: sinArchivos,
};

export const TIPOS_BLOQUE_ESTATICOS: readonly TipoBloque[] = [
  HERO,
  TEXTO,
  TIPO_BLOQUE_GALERIA,
  SERVICIOS,
  TESTIMONIOS,
  MAPA,
  LLAMADA_ACCION,
  TIPO_BLOQUE_SECUENCIA,
  TIPO_BLOQUE_CINTA,
];
