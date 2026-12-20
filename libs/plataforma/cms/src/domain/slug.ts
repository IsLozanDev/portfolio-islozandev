import { SlugInvalidoError } from './errores.js';

/** Rutas del sitio que usarán el portal (90), las noticias (88) y la vista previa; cada spec ajusta la lista. */
export const SLUGS_RESERVADOS: readonly string[] = ['cuenta', 'noticias', 'vista-previa'];

const LONGITUD_MAXIMA = 80;
/** Minúsculas y dígitos separados por un guion, sin guion al borde. El mismo CHECK que `cms.pagina.slug`. */
const FORMATO_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Ruta de una página dentro de su sitio, única por sitio (TR-RN-042). */
export class Slug {
  private constructor(readonly valor: string) {}

  static crear(texto: string): Slug {
    if (texto.length > LONGITUD_MAXIMA) throw new SlugInvalidoError(`lleva como máximo ${LONGITUD_MAXIMA} caracteres`);
    if (!FORMATO_SLUG.test(texto)) {
      throw new SlugInvalidoError('solo minúsculas y dígitos separados por un guion, sin guion al inicio ni al final');
    }
    if (SLUGS_RESERVADOS.includes(texto)) throw new SlugInvalidoError(`«${texto}» está reservado`);
    return new Slug(texto);
  }
}
