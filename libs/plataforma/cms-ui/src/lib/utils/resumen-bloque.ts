import { esTipoEstatico, type BloquePagina, type TipoEstatico } from '@vitrina/plataforma/cms-render';

/** Palabras del texto que se muestran cuando el bloque no tiene título. */
const PALABRAS_DE_RESUMEN = 8;
const PUNTOS_SUSPENSIVOS = '…';
const MARCAS_MARKDOWN = /[#*_>`[\]()!|-]+/g;
const ESPACIOS = /\s+/;

type Contenido = Record<string, unknown>;

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');
const primeroDe = (lista: unknown): Contenido => (Array.isArray(lista) && lista.length > 0 ? (lista[0] as Contenido) : {});

/** El texto del que salen las primeras palabras cuando no hay título. */
const TEXTO_SIN_TITULO: Readonly<Record<TipoEstatico, (contenido: Contenido) => string>> = {
  hero: (contenido) => textoDe(contenido['subtitulo']),
  texto: (contenido) => textoDe(contenido['cuerpo']),
  galeria: (contenido) => textoDe(primeroDe(contenido['imagenes'])['alt']),
  servicios: (contenido) => textoDe(primeroDe(contenido['items'])['nombre']),
  testimonios: (contenido) => textoDe(primeroDe(contenido['items'])['cita']),
  mapa: (contenido) => textoDe(contenido['direccion']),
  llamada_accion: (contenido) => textoDe(contenido['texto']),
};

/** El título del bloque o, sin título, sus primeras palabras sin marcas de Markdown. */
export function resumirBloque(bloque: BloquePagina): string {
  const titulo = textoDe(bloque.contenido['titulo']).trim();
  if (titulo) return titulo;
  if (!esTipoEstatico(bloque.tipo)) return '';
  return primerasPalabras(TEXTO_SIN_TITULO[bloque.tipo](bloque.contenido));
}

function primerasPalabras(texto: string): string {
  const palabras = texto.replace(MARCAS_MARKDOWN, ' ').trim().split(ESPACIOS).filter(Boolean);
  const resumen = palabras.slice(0, PALABRAS_DE_RESUMEN).join(' ');
  return palabras.length > PALABRAS_DE_RESUMEN ? `${resumen}${PUNTOS_SUSPENSIVOS}` : resumen;
}
