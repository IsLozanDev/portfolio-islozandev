import type { DefinicionReporte } from './definicion-reporte.js';
import { DefinicionReporteInvalidaError, VistaSinAislamientoError } from './errores.js';

export const COLUMNA_TENANT = 'tenant_id';
export const COLUMNA_SUCURSAL = 'sucursal_id';

/** Lo que el catálogo de PostgreSQL dice de la vista. */
export interface EstructuraVista {
  columnas: readonly string[];
  /** Sin esto la vista corre con los permisos de su dueño y salta la RLS de la tabla base. */
  securityInvoker: boolean;
}

/**
 * TR-RF-096: la vista existe, aplica la RLS, expone el tenant (TR-CA-236) y, con alcance SUCURSAL, la sucursal; y
 * cada columna, filtro y columna de orden de la definición existe en ella. `estructura` null: la vista no existe.
 */
export function exigirVistaValida(definicion: DefinicionReporte, estructura: EstructuraVista | null): void {
  const { codigo, vista } = definicion;
  if (estructura === null) throw new DefinicionReporteInvalidaError([`${codigo}.vista: ${vista} no existe`]);
  if (!estructura.securityInvoker) throw new VistaSinAislamientoError(codigo, vista, 'no tiene security_invoker = true');
  if (!estructura.columnas.includes(COLUMNA_TENANT)) throw new VistaSinAislamientoError(codigo, vista, `no expone ${COLUMNA_TENANT}`);
  if (definicion.alcance === 'SUCURSAL' && !estructura.columnas.includes(COLUMNA_SUCURSAL)) {
    throw new VistaSinAislamientoError(codigo, vista, `no expone ${COLUMNA_SUCURSAL} y el reporte es de alcance SUCURSAL`);
  }
  const faltantes = definicion.columnasUsadas().filter((columna) => !estructura.columnas.includes(columna));
  if (faltantes.length > 0) throw new DefinicionReporteInvalidaError([`${codigo}: la vista ${vista} no tiene ${faltantes.join(', ')}`]);
}
