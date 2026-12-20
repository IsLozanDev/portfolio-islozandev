import { DISPOSICION_LATERAL, esTipoEstatico, type BloquePagina, type TipoEstatico } from '@vitrina/plataforma/cms-render';
import { ANIMACION_NINGUNA } from './formularios-bloque';

/** Palabras del texto que se muestran cuando el bloque no tiene título. */
const PALABRAS_DE_RESUMEN = 8;
const PUNTOS_SUSPENSIVOS = '…';
const MARCAS_MARKDOWN = /[#*_>`[\]()!|-]+/g;
const ESPACIOS = /\s+/;
const SEPARADOR_DETALLE = ' · ';
/** Los que se mueven siempre, sin campo `animacion` (84c). */
const TIPOS_CON_MOVIMIENTO_PROPIO: readonly string[] = ['secuencia', 'cinta'];

type Contenido = Record<string, unknown>;

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');
const cantidadDe = (lista: unknown): number => (Array.isArray(lista) ? lista.length : 0);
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
  secuencia: (contenido) => textoDe(contenido['antetitulo']),
  cinta: () => '',
};

/** Lo que se suma al resumen en los tipos que se cuentan por partes: «Así se arma… · 4 capas», «5 frases». */
const CANTIDAD_DE_PARTES: Readonly<Partial<Record<TipoEstatico, (contenido: Contenido) => string>>> = {
  secuencia: (contenido) => `${cantidadDe(contenido['capas'])} capas`,
  cinta: (contenido) => `${cantidadDe(contenido['frases'])} frases`,
};

/** El título del bloque o, sin título, sus primeras palabras sin marcas de Markdown; y sus partes, si se cuentan. */
export function resumirBloque(bloque: BloquePagina): string {
  const principal = textoPrincipal(bloque);
  const partes = esTipoEstatico(bloque.tipo) ? CANTIDAD_DE_PARTES[bloque.tipo]?.(bloque.contenido) : undefined;
  return [principal, partes].filter(Boolean).join(SEPARADOR_DETALLE);
}

/** Si el bloque se mueve al desplazarse: la fila lo marca con el ícono `animation`. */
export function tieneMovimiento(bloque: BloquePagina): boolean {
  if (TIPOS_CON_MOVIMIENTO_PROPIO.includes(bloque.tipo)) return true;
  if (bloque.contenido['disposicion'] === DISPOSICION_LATERAL) return true;
  const animacion = bloque.contenido['animacion'];
  return typeof animacion === 'string' && animacion !== ANIMACION_NINGUNA;
}

function textoPrincipal(bloque: BloquePagina): string {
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
