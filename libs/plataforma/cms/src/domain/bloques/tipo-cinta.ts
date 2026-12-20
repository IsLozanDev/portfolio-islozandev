import { lista, objeto, sinArchivos, texto } from './fragmentos-esquema.js';
import type { TipoBloque } from './tipo-bloque.js';

const FRASES_MINIMAS = 2;
const FRASES_MAXIMAS = 8;
const FRASE_LONGITUD_MAXIMA = 60;

/** Franja de frases en fila que avanza de lado con el desplazamiento (84c). */
export const TIPO_BLOQUE_CINTA: TipoBloque = {
  codigo: 'cinta',
  nombre: 'Cinta de frases',
  dinamico: false,
  esquema: objeto({ frases: lista(texto(1, FRASE_LONGITUD_MAXIMA), FRASES_MAXIMAS, FRASES_MINIMAS) }, ['frases']),
  archivosDe: sinArchivos,
};
