/**
 * Lectura de la entrada del manifiesto: cada problema se anota con su ruta en `detalles` y se sigue leyendo, para
 * informar todos a la vez.
 */

/** Nombre de columna o de vista: se cita en la consulta, así que solo minúsculas, dígitos y guion bajo. */
export const IDENTIFICADOR = /^[a-z_][a-z0-9_]*$/;
const LONGITUD_MAXIMA_IDENTIFICADOR = 63;
export const LONGITUD_MAXIMA_ETIQUETA = 100;

export type Detalles = string[];

export function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

export function leerTexto(valor: unknown, ruta: string, maximo: number, detalles: Detalles): string {
  if (typeof valor === 'string' && valor.trim().length > 0 && valor.length <= maximo) return valor;
  detalles.push(`${ruta}: debe ser un texto de 1 a ${maximo} caracteres`);
  return '';
}

export function leerIdentificador(valor: unknown, ruta: string, detalles: Detalles): string {
  if (typeof valor === 'string' && valor.length <= LONGITUD_MAXIMA_IDENTIFICADOR && IDENTIFICADOR.test(valor)) return valor;
  detalles.push(`${ruta}: debe ser un nombre en minúsculas, dígitos y guion bajo`);
  return '';
}

export function leerUnoDe<T extends string>(valor: unknown, opciones: readonly T[], ruta: string, detalles: Detalles): T {
  if (opciones.includes(valor as T)) return valor as T;
  detalles.push(`${ruta}: debe ser uno de ${opciones.join(', ')}`);
  return opciones[0];
}

export function leerBooleano(valor: unknown, ruta: string, detalles: Detalles): boolean {
  if (typeof valor === 'boolean') return valor;
  detalles.push(`${ruta}: debe ser true o false`);
  return false;
}

/** Arreglo de objetos; con `noVacio`, al menos uno. */
export function leerLista<T>(
  valor: unknown,
  ruta: string,
  detalles: Detalles,
  leerElemento: (elemento: Record<string, unknown>, rutaElemento: string) => T,
  noVacio = false,
): T[] {
  if (!Array.isArray(valor) || (noVacio && valor.length === 0)) {
    detalles.push(`${ruta}: debe ser un arreglo${noVacio ? ' con al menos un elemento' : ''}`);
    return [];
  }
  const elementos: T[] = [];
  valor.forEach((elemento: unknown, indice) => {
    const rutaElemento = `${ruta}[${indice}]`;
    if (esObjeto(elemento)) elementos.push(leerElemento(elemento, rutaElemento));
    else detalles.push(`${rutaElemento}: debe ser un objeto`);
  });
  return elementos;
}

export function exigirUnicos(nombres: readonly string[], ruta: string, detalles: Detalles): void {
  const vistos = new Set<string>();
  for (const nombre of nombres) {
    if (vistos.has(nombre)) detalles.push(`${ruta}: ${nombre} está repetido`);
    vistos.add(nombre);
  }
}
