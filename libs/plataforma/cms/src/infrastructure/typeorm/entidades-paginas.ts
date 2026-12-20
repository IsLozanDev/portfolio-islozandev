import { EntitySchema } from 'typeorm';
import type { EstadoPagina, EstadoVersionPagina } from '../../domain/pagina.js';

// Mapeo ORM de las páginas. El esquema lo define db/02u_cms_paginas.sql (sin synchronize).

/** El bloque en `jsonb`. `contenido` como `object`: el tipo parcial de TypeORM no acepta `Record<string, unknown>`. */
export interface BloqueGuardado {
  id: string;
  tipo: string;
  contenido: object;
}

export interface FilaPagina {
  id: string;
  tenantId: string;
  sitioId: string;
  slug: string;
  estado: EstadoPagina;
  esPortada: boolean;
  versionPublicada: number | null;
  primeraPublicacionEn: Date | null;
  publicadaEn: Date | null;
  version: number;
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
}

export interface FilaVersionPagina {
  id: string;
  tenantId: string;
  paginaId: string;
  numero: number;
  estado: EstadoVersionPagina;
  titulo: string;
  bloques: BloqueGuardado[];
  creadoEn: Date;
  creadoPor: string;
  actualizadoEn: Date;
  actualizadoPor: string;
  publicadaEn: Date | null;
  publicadaPor: string | null;
}

export const PaginaEntidad = new EntitySchema<FilaPagina>({
  name: 'PaginaCms',
  schema: 'cms',
  tableName: 'pagina',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    sitioId: { name: 'sitio_id', type: 'uuid' },
    slug: { type: 'varchar', length: 80 },
    estado: { type: 'varchar', length: 12 },
    esPortada: { name: 'es_portada', type: 'boolean' },
    versionPublicada: { name: 'version_publicada', type: 'integer', nullable: true },
    primeraPublicacionEn: { name: 'primera_publicacion_en', type: 'timestamptz', nullable: true },
    publicadaEn: { name: 'publicada_en', type: 'timestamptz', nullable: true },
    version: { type: 'integer' },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
    creadoPor: { name: 'creado_por', type: 'uuid' },
    actualizadoEn: { name: 'actualizado_en', type: 'timestamptz' },
    actualizadoPor: { name: 'actualizado_por', type: 'uuid' },
  },
});

export const VersionPaginaEntidad = new EntitySchema<FilaVersionPagina>({
  name: 'VersionPaginaCms',
  schema: 'cms',
  tableName: 'version_pagina',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    paginaId: { name: 'pagina_id', type: 'uuid' },
    numero: { type: 'integer' },
    estado: { type: 'varchar', length: 10 },
    titulo: { type: 'varchar', length: 120 },
    bloques: { type: 'jsonb' },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
    creadoPor: { name: 'creado_por', type: 'uuid' },
    actualizadoEn: { name: 'actualizado_en', type: 'timestamptz' },
    actualizadoPor: { name: 'actualizado_por', type: 'uuid' },
    publicadaEn: { name: 'publicada_en', type: 'timestamptz', nullable: true },
    publicadaPor: { name: 'publicada_por', type: 'uuid', nullable: true },
  },
});
