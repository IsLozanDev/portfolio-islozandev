import { ErrorAgente } from '../errores.js';

const EQUIPO_LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/** El origen de la API. Exige `https`, salvo contra el mismo equipo. */
export function urlDeApi(texto: string): string {
  const url = URL.parse(texto);
  if (!url) throw new ErrorAgente('La URL de la API no es válida');
  const esSegura = url.protocol === 'https:' || (url.protocol === 'http:' && EQUIPO_LOCAL.has(url.hostname));
  if (!esSegura) throw new ErrorAgente('La URL de la API tiene que empezar con https://');
  return url.origin;
}
