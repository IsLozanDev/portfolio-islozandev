import type { EstadoComprobante, TipoComprobante } from './estado-comprobante';

/** Filtros de la lista. Fechas de emisión `YYYY-MM-DD`, ambas incluidas. */
export interface FiltroMonitor {
  desde: string;
  hasta: string;
  sucursalId?: string;
  tipo?: TipoComprobante;
  estado?: EstadoComprobante;
  soloVencidos: boolean;
  pagina: number;
}

/** Los totales y la exportación no paginan. */
export type FiltroMonitorSinPagina = Omit<FiltroMonitor, 'pagina'>;

/** Query params de `/admin/fe/monitor`: los mismos nombres que la API, así la lista y la API se arman igual. */
export const PARAMETRO_URL_MONITOR = {
  desde: 'fecha_desde',
  hasta: 'fecha_hasta',
  sucursalId: 'sucursal_id',
  tipo: 'tipo',
  estado: 'estado',
  vencido: 'vencido',
  pagina: 'pagina',
  tamano: 'tamano',
} as const;

/** Clave del `state` de la navegación con la que el detalle vuelve a la lista con sus filtros. */
export const ESTADO_RETORNO_MONITOR = 'retornoMonitor';

/** Sin rango en la URL: hoy y los 6 días anteriores. */
export const DIAS_RANGO_POR_DEFECTO = 7;
/** El máximo de la API (`RANGO_INVALIDO`), contando ambos extremos. */
export const MAXIMO_DIAS_RANGO = 92;
export const TAMANO_PAGINA_MONITOR = 50;
export const PRIMERA_PAGINA_MONITOR = 1;
