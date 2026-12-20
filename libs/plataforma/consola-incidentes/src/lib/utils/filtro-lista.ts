import type { Params, ParamMap } from '@angular/router';
import { tamanoPaginaDesdeTexto, tamanoPaginaParaUrl } from '@vitrina/shared/ui';
import { ESTADOS_INCIDENTE, type EstadoIncidente } from '../models/estados-incidente';

/** Vista por defecto: `BORRADOR` y `ABIERTO` juntos, por vencimiento. */
export const VISTA_ACTIVOS = 'ACTIVOS';
/** Todos los estados, como los ordena la API (del más reciente al más antiguo). */
export const VISTA_TODOS = 'TODOS';
export type VistaIncidentes = EstadoIncidente | typeof VISTA_ACTIVOS | typeof VISTA_TODOS;

export interface FiltroLista {
  vista: VistaIncidentes;
  pagina: number;
  tamano: number;
}

export const PARAMETRO_URL = { estado: 'estado', pagina: 'pagina', tamano: 'tamano' } as const;

const PRIMERA_PAGINA = 1;
const VISTAS: readonly string[] = [VISTA_ACTIVOS, VISTA_TODOS, ...ESTADOS_INCIDENTE];

/** Filtro desde la URL; sin `estado` (o con uno desconocido) la vista es la de activos. */
export function filtroDesdeUrl(parametros: ParamMap): FiltroLista {
  const estado = parametros.get(PARAMETRO_URL.estado);
  const pagina = Number(parametros.get(PARAMETRO_URL.pagina));
  return {
    vista: estado !== null && VISTAS.includes(estado) ? (estado as VistaIncidentes) : VISTA_ACTIVOS,
    pagina: Number.isInteger(pagina) && pagina >= PRIMERA_PAGINA ? pagina : PRIMERA_PAGINA,
    tamano: tamanoPaginaDesdeTexto(parametros.get(PARAMETRO_URL.tamano)),
  };
}

/** La vista de activos, la primera página y el tamaño por defecto quedan fuera de la URL. */
export function parametrosUrlDe(filtro: FiltroLista): Params {
  return {
    [PARAMETRO_URL.estado]: filtro.vista === VISTA_ACTIVOS ? null : filtro.vista,
    [PARAMETRO_URL.pagina]: filtro.pagina > PRIMERA_PAGINA ? filtro.pagina : null,
    [PARAMETRO_URL.tamano]: tamanoPaginaParaUrl(filtro.tamano),
  };
}

/** `vit-filtros` usa null para su opción «Todos». */
export function vistaDesdeFiltro(valor: string | null | undefined): VistaIncidentes {
  return valor ? (valor as VistaIncidentes) : VISTA_TODOS;
}

export function valorFiltroDe(vista: VistaIncidentes): string | null {
  return vista === VISTA_TODOS ? null : vista;
}

/** El estado que se pide a la API, o null en «Todos». No aplica a la vista de activos. */
export function estadoDeVista(vista: VistaIncidentes): EstadoIncidente | null {
  return vista === VISTA_TODOS || vista === VISTA_ACTIVOS ? null : vista;
}
