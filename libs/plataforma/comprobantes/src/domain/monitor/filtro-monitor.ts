import { ESTADOS_COMPROBANTE, type CodigoTipoComprobante, type EstadoComprobante } from '../comprobante/tipo-comprobante.js';
import { FiltroMonitorInvalidoError, RangoMonitorInvalidoError } from '../errores.js';

/** Los códigos SUNAT que guarda fe.comprobante.tipo: factura, boleta y sus notas. */
export const TIPOS_MONITOR = ['01', '03', '07', '08'] as const satisfies readonly CodigoTipoComprobante[];

/** Filtros del monitor (TR-RF-063). Fechas de emisión `YYYY-MM-DD`, inclusive en ambos extremos. */
export interface FiltroMonitor {
  fechaDesde: string;
  fechaHasta: string;
  sucursalId?: string;
  tipo?: (typeof TIPOS_MONITOR)[number];
  estado?: EstadoComprobante;
  /** De fe.reintento_envio: pasó el plazo de envío. */
  vencido?: boolean;
}

export interface PaginacionMonitor {
  pagina: number;
  tamano: number;
}

/** Acota el `count` de la lista y los totales sobre 100 000 comprobantes por tenant (TR-RNF-002), como el 20b. */
export const MAXIMO_DIAS_RANGO = 92;
export const MAXIMO_FILAS_EXPORTACION = 10_000;
export const TAMANO_PAGINA_DEFECTO = 20;
export const TAMANO_PAGINA_MAXIMO = 100;

const MILISEGUNDOS_POR_DIA = 86_400_000;
const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Rango obligatorio, en orden y de hasta 92 días; tipo y estado de los que existen. */
export function validarFiltroMonitor(filtro: FiltroMonitor): FiltroMonitor {
  exigirRango(filtro.fechaDesde, filtro.fechaHasta);
  if (filtro.tipo !== undefined && !TIPOS_MONITOR.includes(filtro.tipo)) throw new FiltroMonitorInvalidoError('tipo');
  if (filtro.estado !== undefined && !ESTADOS_COMPROBANTE.includes(filtro.estado)) throw new FiltroMonitorInvalidoError('estado');
  return filtro;
}

export function validarPaginacionMonitor(paginacion: Partial<PaginacionMonitor>): PaginacionMonitor {
  const pagina = paginacion.pagina ?? 1;
  const tamano = paginacion.tamano ?? TAMANO_PAGINA_DEFECTO;
  if (!Number.isInteger(pagina) || pagina < 1) throw new FiltroMonitorInvalidoError('pagina');
  if (!Number.isInteger(tamano) || tamano < 1 || tamano > TAMANO_PAGINA_MAXIMO) throw new FiltroMonitorInvalidoError('tamano');
  return { pagina, tamano };
}

function exigirRango(desde: string | undefined, hasta: string | undefined): void {
  const inicio = desde ? diaCalendario(desde) : null;
  const fin = hasta ? diaCalendario(hasta) : null;
  if (inicio === null || fin === null || fin < inicio) throw new RangoMonitorInvalidoError(MAXIMO_DIAS_RANGO);
  if ((fin - inicio) / MILISEGUNDOS_POR_DIA >= MAXIMO_DIAS_RANGO) throw new RangoMonitorInvalidoError(MAXIMO_DIAS_RANGO);
}

/** Milisegundos del día a medianoche UTC, o null si no es una fecha que exista (2026-02-30). */
function diaCalendario(valor: string): number | null {
  if (!FORMATO_FECHA.test(valor)) return null;
  const instante = new Date(`${valor}T00:00:00Z`);
  return instante.toISOString().startsWith(valor) ? instante.getTime() : null;
}
