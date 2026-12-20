import { type Contenido, idDe, imagen, lista, objeto, texto, textoOpcional } from './fragmentos-esquema.js';
import type { TipoBloque } from './tipo-bloque.js';

const CAPAS_MINIMAS = 2;
const CAPAS_MAXIMAS = 6;

const capa = objeto({ imagen: imagen(), titulo: texto(1, 60), texto: textoOpcional(240) }, ['imagen', 'titulo']);

/** Sección fija en la que cada tramo de desplazamiento deja caer una capa sobre la imagen base (84c). */
export const TIPO_BLOQUE_SECUENCIA: TipoBloque = {
  codigo: 'secuencia',
  nombre: 'Secuencia por pasos',
  dinamico: false,
  esquema: objeto(
    { antetitulo: textoOpcional(60), titulo: texto(1, 120), base: imagen(), capas: lista(capa, CAPAS_MAXIMAS, CAPAS_MINIMAS) },
    ['titulo', 'base', 'capas'],
  ),
  archivosDe: (contenido: Contenido) => [
    ...idDe(contenido['base']),
    ...(contenido['capas'] as Contenido[]).flatMap((capaValidada) => idDe(capaValidada['imagen'])),
  ],
};
