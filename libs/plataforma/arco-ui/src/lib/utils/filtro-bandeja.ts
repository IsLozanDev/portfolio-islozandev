import type { Params, ParamMap } from '@angular/router';
import { tamanoPaginaDesdeTexto, tamanoPaginaParaUrl } from '@vitrina/shared/ui';
import { DERECHOS_ARCO, type DerechoArco } from '../models/derechos-arco';
import { ESTADOS_ARCO, type EstadoArco } from '../models/estados-arco';
import type { FiltroSolicitudesArco } from '../models/solicitud-arco';

/** Vista por defecto: las tres abiertas, por vencimiento. */
export const VISTA_ABIERTAS = 'ABIERTAS';
/** Todos los estados, de la más reciente a la más antigua. */
export const VISTA_TODAS = 'TODAS';
export type VistaBandeja = EstadoArco | typeof VISTA_ABIERTAS | typeof VISTA_TODAS;

export interface FiltroBandeja {
  vista: VistaBandeja;
  derecho: DerechoArco | null;
  soloVencidas: boolean;
  pagina: number;
  tamano: number;
}

export const PARAMETRO_URL = { estado: 'estado', derecho: 'derecho', vencidas: 'vencidas', pagina: 'pagina', tamano: 'tamano' } as const;

const PRIMERA_PAGINA = 1;
const VERDADERO = 'true';
const VISTAS: readonly string[] = [VISTA_ABIERTAS, VISTA_TODAS, ...ESTADOS_ARCO];
const DERECHOS: readonly string[] = DERECHOS_ARCO;

/** Filtro desde la URL; sin `estado` (o con uno desconocido) la vista es la de abiertas. */
export function filtroDesdeUrl(parametros: ParamMap): FiltroBandeja {
  const estado = parametros.get(PARAMETRO_URL.estado);
  const derecho = parametros.get(PARAMETRO_URL.derecho);
  const pagina = Number(parametros.get(PARAMETRO_URL.pagina));
  return {
    vista: estado !== null && VISTAS.includes(estado) ? (estado as VistaBandeja) : VISTA_ABIERTAS,
    derecho: derecho !== null && DERECHOS.includes(derecho) ? (derecho as DerechoArco) : null,
    soloVencidas: parametros.get(PARAMETRO_URL.vencidas) === VERDADERO,
    pagina: Number.isInteger(pagina) && pagina >= PRIMERA_PAGINA ? pagina : PRIMERA_PAGINA,
    tamano: tamanoPaginaDesdeTexto(parametros.get(PARAMETRO_URL.tamano)),
  };
}

/** La vista de abiertas, la primera página y el tamaño por defecto quedan fuera de la URL. */
export function parametrosUrlDe(filtro: FiltroBandeja): Params {
  return {
    [PARAMETRO_URL.estado]: filtro.vista === VISTA_ABIERTAS ? null : filtro.vista,
    [PARAMETRO_URL.derecho]: filtro.derecho,
    [PARAMETRO_URL.vencidas]: filtro.soloVencidas ? VERDADERO : null,
    [PARAMETRO_URL.pagina]: filtro.pagina > PRIMERA_PAGINA ? filtro.pagina : null,
    [PARAMETRO_URL.tamano]: tamanoPaginaParaUrl(filtro.tamano),
  };
}

/** `vit-filtros` usa null para su opción «Todas». */
export function vistaDesdeFiltro(valor: string | null | undefined): VistaBandeja {
  return valor ? (valor as VistaBandeja) : VISTA_TODAS;
}

export function valorFiltroDe(vista: VistaBandeja): string | null {
  return vista === VISTA_TODAS ? null : vista;
}

export function consultaDe({ vista, derecho, soloVencidas, pagina, tamano }: FiltroBandeja): FiltroSolicitudesArco {
  const estado = vista === VISTA_ABIERTAS || vista === VISTA_TODAS ? undefined : vista;
  return { estado, derecho: derecho ?? undefined, soloAbiertas: vista === VISTA_ABIERTAS, soloVencidas, pagina, tamano };
}
