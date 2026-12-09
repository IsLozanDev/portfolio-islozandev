import type { ContextoUsuario } from '@vitrina/shared/auth';
import { MENSAJES_SHELL } from '../models/mensajes-shell';
import type { NodoMenu } from '../models/nodo-menu';

type OpcionMenu = ContextoUsuario['menu'][number];
type HijosPorPadre = ReadonlyMap<string | null, readonly OpcionMenu[]>;

export const ICONO_POR_DEFECTO = 'circle';
/** No choca con las opciones del manifiesto, que van con prefijo de producto (`plat.…`). */
export const CODIGO_NODO_INICIO = 'inicio';
const ICONO_INICIO = 'home';

/** «Inicio» primero, si la app tiene página de inicio; no viene del manifiesto ni pide permiso. */
export function conInicio(arbol: NodoMenu[], rutaInicio: string | undefined): NodoMenu[] {
  if (!rutaInicio) return arbol;
  return [{ codigo: CODIGO_NODO_INICIO, nombre: MENSAJES_SHELL.inicio, ruta: rutaInicio, icono: ICONO_INICIO, hijos: [] }, ...arbol];
}

/**
 * Deja las opciones de la app: las que empiezan por `prefijo` y los agrupadores (`ruta` nula), que
 * `construirArbolMenu` descarta si quedan sin hijos. Sin prefijo devuelve el menú entero.
 */
export function filtrarMenuPorPrefijo(menu: readonly OpcionMenu[], prefijo: string | undefined): OpcionMenu[] {
  if (!prefijo) return [...menu];
  return menu.filter((opcion) => opcion.ruta === null || opcion.ruta.startsWith(prefijo));
}

/**
 * Arma el árbol del menú desde la lista plana de `mi-contexto`. Una opción cuyo padre no vino
 * (sin permiso o fuera del manifiesto) sube a la raíz; un nodo sin hijos ni ruta no se pinta.
 */
export function construirArbolMenu(menu: readonly OpcionMenu[]): NodoMenu[] {
  const codigos = new Set(menu.map((opcion) => opcion.codigo));
  const hijosPorPadre = new Map<string | null, OpcionMenu[]>();
  for (const opcion of menu) {
    const padre = opcion.padre !== null && codigos.has(opcion.padre) ? opcion.padre : null;
    hijosPorPadre.set(padre, [...(hijosPorPadre.get(padre) ?? []), opcion]);
  }
  return construirNivel(null, hijosPorPadre);
}

function construirNivel(padre: string | null, hijosPorPadre: HijosPorPadre): NodoMenu[] {
  return [...(hijosPorPadre.get(padre) ?? [])]
    .sort(compararOpciones)
    .map((opcion) => crearNodo(opcion, construirNivel(opcion.codigo, hijosPorPadre)))
    .filter((nodo) => nodo.hijos.length > 0 || nodo.ruta !== null);
}

function crearNodo(opcion: OpcionMenu, hijos: NodoMenu[]): NodoMenu {
  return {
    codigo: opcion.codigo,
    nombre: opcion.nombre,
    ruta: hijos.length > 0 ? null : opcion.ruta,
    icono: opcion.icono ?? ICONO_POR_DEFECTO,
    hijos,
  };
}

function compararOpciones(una: OpcionMenu, otra: OpcionMenu): number {
  return una.orden - otra.orden || una.nombre.localeCompare(otra.nombre, 'es');
}
