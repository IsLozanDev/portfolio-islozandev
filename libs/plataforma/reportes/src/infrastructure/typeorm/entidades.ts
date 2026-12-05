import { EntitySchema } from 'typeorm';
import type { ColumnaReporte } from '../../domain/columna-reporte.js';
import type { AlcanceReporte, FormatoReporte, OrdenReporte } from '../../domain/definicion-reporte.js';
import type { FiltroReporte } from '../../domain/filtro-reporte.js';

// Mapeo ORM de rep.definicion. El esquema lo define db/02l_rep.sql (sin synchronize): aquí solo se describe.

export interface FilaDefinicionReporte {
  codigo: string;
  productoCodigo: string;
  nombre: string;
  descripcion: string | null;
  vista: string;
  alcance: AlcanceReporte;
  permiso: string;
  datosPersonales: boolean;
  formatos: FormatoReporte[];
  filtros: FiltroReporte[];
  columnas: ColumnaReporte[];
  orden: OrdenReporte[];
  huella: string;
  versionManifiesto: string;
  activo: boolean;
  actualizadoEn: Date;
}

export const DefinicionReporteEntidad = new EntitySchema<FilaDefinicionReporte>({
  name: 'DefinicionReporte',
  schema: 'rep',
  tableName: 'definicion',
  columns: {
    codigo: { type: 'varchar', length: 80, primary: true },
    productoCodigo: { name: 'producto_codigo', type: 'varchar', length: 10 },
    nombre: { type: 'varchar', length: 100 },
    descripcion: { type: 'varchar', length: 300, nullable: true },
    vista: { type: 'varchar', length: 130 },
    alcance: { type: 'varchar', length: 8 },
    permiso: { type: 'varchar', length: 100 },
    datosPersonales: { name: 'datos_personales', type: 'boolean' },
    formatos: { type: 'text', array: true },
    filtros: { type: 'jsonb' },
    columnas: { type: 'jsonb' },
    orden: { type: 'jsonb' },
    huella: { type: 'varchar', length: 64 },
    versionManifiesto: { name: 'version_manifiesto', type: 'varchar', length: 20 },
    activo: { type: 'boolean', default: true },
    actualizadoEn: { name: 'actualizado_en', type: 'timestamptz' },
  },
});

export const ENTIDADES_REP = [DefinicionReporteEntidad];
