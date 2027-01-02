import { EntitySchema } from 'typeorm';
import type { LlavePublicaEdge } from '@vitrina/shared/contracts';

// Mapeo ORM de las tablas de edge. El esquema lo define db/03j_edge.sql (sin synchronize): aquí solo se describe lo
// que ya existe.

export interface FilaAgente {
  id: string;
  tenantId: string;
  sucursalId: string;
  nombreEquipo: string;
  sistemaOperativo: string;
  versionAgente: string;
  llavePublica: LlavePublicaEdge;
  huellaLlave: string;
  enroladoEn: Date;
  ultimaConexionEn: Date | null;
  revocadoEn: Date | null;
  revocadoPor: string | null;
  /** `bigint`: el driver lo entrega como texto. */
  version: string;
}

export interface FilaCodigoActivacion {
  id: string;
  tenantId: string;
  sucursalId: string;
  codigoHash: string;
  generadoPor: string;
  generadoEn: Date;
  venceEn: Date;
  usadoEn: Date | null;
  agenteId: string | null;
  anuladoEn: Date | null;
}

export const AgenteEntidad = new EntitySchema<FilaAgente>({
  name: 'AgenteEdge',
  schema: 'edge',
  tableName: 'agente',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    sucursalId: { name: 'sucursal_id', type: 'uuid' },
    nombreEquipo: { name: 'nombre_equipo', type: 'varchar', length: 60 },
    sistemaOperativo: { name: 'sistema_operativo', type: 'varchar', length: 80 },
    versionAgente: { name: 'version_agente', type: 'varchar', length: 20 },
    llavePublica: { name: 'llave_publica', type: 'jsonb' },
    huellaLlave: { name: 'huella_llave', type: 'char', length: 43 },
    enroladoEn: { name: 'enrolado_en', type: 'timestamptz' },
    ultimaConexionEn: { name: 'ultima_conexion_en', type: 'timestamptz', nullable: true },
    revocadoEn: { name: 'revocado_en', type: 'timestamptz', nullable: true },
    revocadoPor: { name: 'revocado_por', type: 'uuid', nullable: true },
    version: { type: 'bigint' },
  },
});

export const CodigoActivacionEntidad = new EntitySchema<FilaCodigoActivacion>({
  name: 'CodigoActivacionEdge',
  schema: 'edge',
  tableName: 'codigo_activacion',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    sucursalId: { name: 'sucursal_id', type: 'uuid' },
    codigoHash: { name: 'codigo_hash', type: 'char', length: 64 },
    generadoPor: { name: 'generado_por', type: 'uuid' },
    generadoEn: { name: 'generado_en', type: 'timestamptz' },
    venceEn: { name: 'vence_en', type: 'timestamptz' },
    usadoEn: { name: 'usado_en', type: 'timestamptz', nullable: true },
    agenteId: { name: 'agente_id', type: 'uuid', nullable: true },
    anuladoEn: { name: 'anulado_en', type: 'timestamptz', nullable: true },
  },
});

export const ENTIDADES_EDGE = [AgenteEntidad, CodigoActivacionEntidad];
