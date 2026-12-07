import type { ParamMap, Params } from '@angular/router';
import { ESTADOS_COMPROBANTE, TIPOS_COMPROBANTE, type EstadoComprobante, type TipoComprobante } from '../models/estado-comprobante';
import { DIAS_RANGO_POR_DEFECTO, MAXIMO_DIAS_RANGO, PARAMETRO_URL_MONITOR, PRIMERA_PAGINA_MONITOR, type FiltroMonitor } from '../models/filtro-monitor';
import { diaEnLima } from './fechas';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MILISEGUNDOS_POR_DIA = 86_400_000;
const VERDADERO = 'true';

export interface RangoFechas {
  desde: string;
  hasta: string;
}

/** Hoy y los 6 días anteriores, en Lima. */
export function rangoPorDefecto(ahora: Date): RangoFechas {
  return { desde: diaEnLima(new Date(ahora.getTime() - (DIAS_RANGO_POR_DEFECTO - 1) * MILISEGUNDOS_POR_DIA)), hasta: diaEnLima(ahora) };
}

/** Fechas que existen, en orden y de hasta 92 días contando ambos extremos: lo mismo que exige la API. */
export function esRangoValido({ desde, hasta }: RangoFechas): boolean {
  const inicio = diaCalendario(desde);
  const fin = diaCalendario(hasta);
  if (inicio === null || fin === null || fin < inicio) return false;
  return (fin - inicio) / MILISEGUNDOS_POR_DIA < MAXIMO_DIAS_RANGO;
}

/** Un rango inválido toma los últimos 7 días; un tipo, estado o página que no existe se ignora. */
export function filtroMonitorDesdeUrl(parametros: ParamMap, ahora: Date): FiltroMonitor {
  return {
    ...rangoDesdeUrl(parametros, ahora),
    sucursalId: parametros.get(PARAMETRO_URL_MONITOR.sucursalId)?.trim() || undefined,
    tipo: valorDeLista(parametros.get(PARAMETRO_URL_MONITOR.tipo), TIPOS_COMPROBANTE) as TipoComprobante | undefined,
    estado: valorDeLista(parametros.get(PARAMETRO_URL_MONITOR.estado), ESTADOS_COMPROBANTE) as EstadoComprobante | undefined,
    soloVencidos: parametros.get(PARAMETRO_URL_MONITOR.vencido) === VERDADERO,
    pagina: paginaDesdeUrl(parametros.get(PARAMETRO_URL_MONITOR.pagina)),
  };
}

/** `null` saca el parámetro. El rango siempre va: el enlace se comparte con el mismo período. */
export function filtroMonitorParaUrl(filtro: FiltroMonitor): Params {
  return {
    [PARAMETRO_URL_MONITOR.desde]: filtro.desde,
    [PARAMETRO_URL_MONITOR.hasta]: filtro.hasta,
    [PARAMETRO_URL_MONITOR.sucursalId]: filtro.sucursalId ?? null,
    [PARAMETRO_URL_MONITOR.tipo]: filtro.tipo ?? null,
    [PARAMETRO_URL_MONITOR.estado]: filtro.estado ?? null,
    [PARAMETRO_URL_MONITOR.vencido]: filtro.soloVencidos ? VERDADERO : null,
    [PARAMETRO_URL_MONITOR.pagina]: filtro.pagina > PRIMERA_PAGINA_MONITOR ? filtro.pagina : null,
  };
}

function rangoDesdeUrl(parametros: ParamMap, ahora: Date): RangoFechas {
  const rango = { desde: parametros.get(PARAMETRO_URL_MONITOR.desde) ?? '', hasta: parametros.get(PARAMETRO_URL_MONITOR.hasta) ?? '' };
  return esRangoValido(rango) ? rango : rangoPorDefecto(ahora);
}

function valorDeLista(valor: string | null, lista: readonly string[]): string | undefined {
  return valor !== null && lista.includes(valor) ? valor : undefined;
}

function paginaDesdeUrl(valor: string | null): number {
  const pagina = Number(valor);
  return Number.isInteger(pagina) && pagina >= PRIMERA_PAGINA_MONITOR ? pagina : PRIMERA_PAGINA_MONITOR;
}

/** Milisegundos a medianoche UTC, o null si no es una fecha que exista (2026-02-30). */
function diaCalendario(valor: string): number | null {
  if (!FECHA.test(valor)) return null;
  const instante = new Date(`${valor}T00:00:00Z`);
  return instante.toISOString().startsWith(valor) ? instante.getTime() : null;
}
