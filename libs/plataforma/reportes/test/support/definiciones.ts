import { readFileSync } from 'node:fs';
import { DefinicionReporte } from '../../src/domain/definicion-reporte.js';
import type { EstructuraVista } from '../../src/domain/estructura-vista.js';

// El manifiesto PLAT vive en seguridad (lo aplica su CLI); aquí se lee como archivo, no se importa.
export const RUTA_MANIFIESTO = new URL('../../../seguridad/manifiesto/plat.manifiesto.json', import.meta.url);

interface ManifiestoPlat {
  version: string;
  permisos: { codigo: string; alcance_minimo: string; sensible: boolean }[];
  roles_predefinidos: { codigo: string; permisos: string[] }[];
  reportes: Record<string, unknown>[];
}

export const MANIFIESTO_PLAT: ManifiestoPlat = JSON.parse(readFileSync(RUTA_MANIFIESTO, 'utf8'));
export const PERMISOS_PLAT: readonly string[] = MANIFIESTO_PLAT.permisos.map((permiso) => permiso.codigo);

/** La entrada `plat.comprobantes_emitidos` tal como está en el manifiesto. */
export const COMPROBANTES_EMITIDOS: Readonly<Record<string, unknown>> = MANIFIESTO_PLAT.reportes[0];

export const CONTEXTO_PLAT = { productoCodigo: 'PLAT', permisosDeclarados: new Set(PERMISOS_PLAT) };

/** El reporte de referencia con los cambios que pida la prueba. */
export function definicionPlat(cambios: Record<string, unknown> = {}): DefinicionReporte {
  return DefinicionReporte.crear({ ...COMPROBANTES_EMITIDOS, ...cambios }, CONTEXTO_PLAT);
}

/** Lo que el catálogo dice de rep_plat.comprobantes_emitidos (db/02l_rep.sql). */
export const ESTRUCTURA_COMPROBANTES: EstructuraVista = {
  columnas: ['tenant_id', 'sucursal_id', 'fecha_emision', 'tipo', 'serie', 'numero', 'moneda', 'estado', 'total_gravado', 'igv', 'total'],
  securityInvoker: true,
};
