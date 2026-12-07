import { EntitySchema } from 'typeorm';

// Mapeo ORM de las tablas de incidentes (db/02o_aud_incidentes.sql, spec 63). Sin synchronize.

const SOLO_LECTURA = { insert: false, update: false } as const;

export interface FilaIncidente {
  id: string;
  tenantId: string;
  codigo: string;
  origen: string;
  eventoOrigenId: string | null;
  fechaConocimiento: Date | null;
  descripcion: string;
  categoriasDatos: string[];
  titularesEstimados: number | null;
  medidas: string | null;
  estado: string;
  /** Generada: fecha_conocimiento + 48 h. */
  venceEn?: Date | null;
  notificadoAnpdEn: Date | null;
  justificacionTardia: string | null;
  motivoDescarte: string | null;
  registradoPor: string | null;
  creadoEn: Date;
  modificadoEn: Date | null;
  version: number;
}

export const IncidenteEntidad = new EntitySchema<FilaIncidente>({
  name: 'IncidenteDatos',
  schema: 'aud',
  tableName: 'incidente',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    codigo: { type: 'varchar', length: 13 },
    origen: { type: 'varchar', length: 10 },
    eventoOrigenId: { name: 'evento_origen_id', type: 'uuid', nullable: true },
    fechaConocimiento: { name: 'fecha_conocimiento', type: 'timestamptz', nullable: true },
    descripcion: { type: 'varchar', length: 4000 },
    categoriasDatos: { name: 'categorias_datos', type: 'text', array: true },
    titularesEstimados: { name: 'titulares_estimados', type: 'integer', nullable: true },
    medidas: { type: 'varchar', length: 4000, nullable: true },
    estado: { type: 'varchar', length: 25 },
    venceEn: { name: 'vence_en', type: 'timestamptz', nullable: true, ...SOLO_LECTURA },
    notificadoAnpdEn: { name: 'notificado_anpd_en', type: 'timestamptz', nullable: true },
    justificacionTardia: { name: 'justificacion_tardia', type: 'varchar', length: 2000, nullable: true },
    motivoDescarte: { name: 'motivo_descarte', type: 'varchar', length: 2000, nullable: true },
    registradoPor: { name: 'registrado_por', type: 'uuid', nullable: true },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
    modificadoEn: { name: 'modificado_en', type: 'timestamptz', nullable: true },
    version: { type: 'integer' },
  },
});

export interface FilaIncidenteTenant {
  incidenteId: string;
  tenantAfectadoId: string;
  tenantId: string;
}

export const IncidenteTenantEntidad = new EntitySchema<FilaIncidenteTenant>({
  name: 'IncidenteTenantAfectado',
  schema: 'aud',
  tableName: 'incidente_tenant',
  columns: {
    incidenteId: { name: 'incidente_id', type: 'uuid', primary: true },
    tenantAfectadoId: { name: 'tenant_afectado_id', type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
  },
});

export interface FilaAlertaIncidente {
  incidenteId: string;
  umbralHoras: number;
  emitidaEn: Date;
  tenantId: string;
}

export const AlertaIncidenteEntidad = new EntitySchema<FilaAlertaIncidente>({
  name: 'AlertaIncidente',
  schema: 'aud',
  tableName: 'alerta_incidente',
  columns: {
    incidenteId: { name: 'incidente_id', type: 'uuid', primary: true },
    umbralHoras: { name: 'umbral_horas', type: 'smallint', primary: true },
    emitidaEn: { name: 'emitida_en', type: 'timestamptz' },
    tenantId: { name: 'tenant_id', type: 'uuid' },
  },
});

export interface FilaContadorIncidente {
  tenantId: string;
  anio: number;
  ultimo: number;
}

export const ContadorIncidenteEntidad = new EntitySchema<FilaContadorIncidente>({
  name: 'ContadorIncidente',
  schema: 'aud',
  tableName: 'contador_incidente',
  columns: {
    tenantId: { name: 'tenant_id', type: 'uuid', primary: true },
    anio: { type: 'smallint', primary: true },
    ultimo: { type: 'integer' },
  },
});

export const ENTIDADES_INCIDENTES = [IncidenteEntidad, IncidenteTenantEntidad, AlertaIncidenteEntidad, ContadorIncidenteEntidad];
