import { EntitySchema } from 'typeorm';
import type { EstadoDominio, RegistroDns, TipoDominio } from '../../domain/dominio.js';
import type { DatosMarco } from '../../domain/marco.js';
import { PaginaEntidad, VersionPaginaEntidad } from './entidades-paginas.js';

// Mapeo ORM de las tablas de cms. El esquema lo define db/02m_cms.sql (sin synchronize): aquí solo se describe lo
// que ya existe.

export interface FilaSitio {
  id: string;
  tenantId: string;
  productoCodigo: string;
  subdominio: string;
  idioma: string;
  logoArchivoId: string | null;
  faviconArchivoId: string | null;
  colorPrimario: string;
  colorSecundario: string;
  tipografia: string;
  /** `db/02v_cms_marco_sitio.sql` (spec 84d). */
  marco: DatosMarco;
  activo: boolean;
  version: number;
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
}

export interface FilaDominio {
  id: string;
  tenantId: string;
  sitioId: string;
  host: string;
  tipo: TipoDominio;
  estado: EstadoDominio;
  registrosDns: RegistroDns[];
  verificacionDesde: Date | null;
  ultimaVerificacionEn: Date | null;
  verificadoEn: Date | null;
  activadoEn: Date | null;
  ultimoError: string | null;
  version: number;
  creadoEn: Date;
  actualizadoEn: Date;
}

export const SitioEntidad = new EntitySchema<FilaSitio>({
  name: 'SitioCms',
  schema: 'cms',
  tableName: 'sitio',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    productoCodigo: { name: 'producto_codigo', type: 'varchar', length: 10 },
    subdominio: { type: 'varchar', length: 40 },
    idioma: { type: 'varchar', length: 5 },
    logoArchivoId: { name: 'logo_archivo_id', type: 'uuid', nullable: true },
    faviconArchivoId: { name: 'favicon_archivo_id', type: 'uuid', nullable: true },
    colorPrimario: { name: 'color_primario', type: 'char', length: 7 },
    colorSecundario: { name: 'color_secundario', type: 'char', length: 7 },
    tipografia: { type: 'varchar', length: 30 },
    marco: { type: 'jsonb' },
    activo: { type: 'boolean' },
    version: { type: 'integer' },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
    creadoPor: { name: 'creado_por', type: 'uuid' },
    actualizadoEn: { name: 'actualizado_en', type: 'timestamptz' },
    actualizadoPor: { name: 'actualizado_por', type: 'uuid' },
  },
});

export const DominioEntidad = new EntitySchema<FilaDominio>({
  name: 'DominioCms',
  schema: 'cms',
  tableName: 'dominio',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    sitioId: { name: 'sitio_id', type: 'uuid' },
    host: { type: 'varchar', length: 253 },
    tipo: { type: 'varchar', length: 10 },
    estado: { type: 'varchar', length: 13 },
    registrosDns: { name: 'registros_dns', type: 'jsonb' },
    verificacionDesde: { name: 'verificacion_desde', type: 'timestamptz', nullable: true },
    ultimaVerificacionEn: { name: 'ultima_verificacion_en', type: 'timestamptz', nullable: true },
    verificadoEn: { name: 'verificado_en', type: 'timestamptz', nullable: true },
    activadoEn: { name: 'activado_en', type: 'timestamptz', nullable: true },
    ultimoError: { name: 'ultimo_error', type: 'varchar', length: 300, nullable: true },
    version: { type: 'integer' },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
    actualizadoEn: { name: 'actualizado_en', type: 'timestamptz' },
  },
});

export interface FilaProducto {
  codigo: string;
  nombre: string;
}

/** Solo lectura del catálogo de productos de SEG, para el nombre comercial (spec 83b). */
export const ProductoSegEntidad = new EntitySchema<FilaProducto>({
  name: 'ProductoCms',
  schema: 'seg',
  tableName: 'producto',
  columns: {
    codigo: { type: 'varchar', primary: true },
    nombre: { type: 'varchar' },
  },
});

export const ENTIDADES_CMS = [SitioEntidad, DominioEntidad, ProductoSegEntidad, PaginaEntidad, VersionPaginaEntidad];
