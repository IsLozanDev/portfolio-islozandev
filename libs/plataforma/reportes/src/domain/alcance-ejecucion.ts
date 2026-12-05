import type { DefinicionReporte } from './definicion-reporte.js';
import { AlcanceTenantRequeridoError, FiltroInvalidoError, SucursalFueraDeAlcanceError } from './errores.js';
import { COLUMNA_SUCURSAL } from './estructura-vista.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `null`: todas las sucursales del tenant. */
export interface AlcanceEjecucion {
  sucursalId: string | null;
}

export interface FiltrosSeparados {
  sucursalPedida: string | undefined;
  filtros: Record<string, unknown>;
}

/**
 * En un reporte SUCURSAL, `sucursal_id` va entre los filtros sin estar declarado: es la sucursal que se pide ver. En
 * uno TENANT no se separa: si el reporte no lo declara, es un filtro no declarado.
 */
export function separarSucursalPedida(definicion: Pick<DefinicionReporte, 'alcance'>, valores: Readonly<Record<string, unknown>>): FiltrosSeparados {
  const { [COLUMNA_SUCURSAL]: sucursal, ...filtros } = valores;
  if (definicion.alcance !== 'SUCURSAL') return { sucursalPedida: undefined, filtros: { ...valores } };
  if (sucursal === undefined || sucursal === null) return { sucursalPedida: undefined, filtros };
  if (typeof sucursal !== 'string' || !UUID.test(sucursal)) throw new FiltroInvalidoError(COLUMNA_SUCURSAL, 'debe ser el id de una sucursal');
  return { sucursalPedida: sucursal, filtros };
}

/**
 * Como la auditoría (20b): quien alcanza el tenant con el permiso del reporte ve todas las sucursales y puede pedir
 * una; el resto queda en su sucursal activa (X-Sucursal-Id) y pedir otra es 403. Un reporte TENANT solo lo ejecuta
 * quien alcanza el tenant.
 */
export function resolverAlcance(
  definicion: Pick<DefinicionReporte, 'alcance'>,
  alcanzaTenant: boolean,
  sucursalActiva: string | undefined,
  sucursalPedida: string | undefined,
): AlcanceEjecucion {
  if (definicion.alcance === 'TENANT') {
    if (!alcanzaTenant) throw new AlcanceTenantRequeridoError();
    return { sucursalId: null };
  }
  if (alcanzaTenant) return { sucursalId: sucursalPedida ?? null };
  if (!sucursalActiva || (sucursalPedida !== undefined && sucursalPedida !== sucursalActiva)) throw new SucursalFueraDeAlcanceError();
  return { sucursalId: sucursalActiva };
}
