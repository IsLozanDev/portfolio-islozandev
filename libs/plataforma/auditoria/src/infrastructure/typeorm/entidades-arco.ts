import { EntitySchema } from 'typeorm';

// Mapeo ORM de las tablas de solicitudes ARCO (db/02q_aud_arco.sql, spec 64; db/02s_aud_arco_atencion.sql, spec 65).
// Sin synchronize.

export interface FilaSolicitudArco {
  id: string;
  tenantId: string;
  numero: string;
  derecho: string;
  descripcion: string;
  canal: string;
  titularTipoDocumento: string;
  titularNumeroDocumento: string;
  titularNombre: string;
  titularCorreo: string | null;
  personaTitularId: string | null;
  documentoArchivoId: string;
  estado: string;
  /** Fechas de calendario `YYYY-MM-DD`. */
  recibidaEn: string;
  plazoDiasHabiles: number;
  venceEn: string;
  alerta50En: string;
  alerta80En: string;
  registradaPor: string | null;
  creadoEn: Date;
  modificadoEn: Date | null;
  version: number;
  atencionIniciadaEn: Date | null;
  decision: string | null;
  fundamento: string | null;
  decididaEn: Date | null;
  decididaPor: string | null;
  ejecutadaEn: Date | null;
  prorrogada: boolean;
  prorrogaJustificacion: string | null;
  prorrogadaEn: Date | null;
  /** Fechas de calendario `YYYY-MM-DD`. */
  venceOriginalEn: string | null;
  respondidaEn: string | null;
  compiladoArchivoId: string | null;
}

export const SolicitudArcoEntidad = new EntitySchema<FilaSolicitudArco>({
  name: 'SolicitudArco',
  schema: 'aud',
  tableName: 'solicitud_arco',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    numero: { type: 'varchar', length: 16 },
    derecho: { type: 'varchar', length: 15 },
    descripcion: { type: 'varchar', length: 2000 },
    canal: { type: 'varchar', length: 10 },
    titularTipoDocumento: { name: 'titular_tipo_documento', type: 'varchar', length: 20 },
    titularNumeroDocumento: { name: 'titular_numero_documento', type: 'varchar', length: 20 },
    titularNombre: { name: 'titular_nombre', type: 'varchar', length: 200 },
    titularCorreo: { name: 'titular_correo', type: 'varchar', length: 254, nullable: true },
    personaTitularId: { name: 'persona_titular_id', type: 'uuid', nullable: true },
    documentoArchivoId: { name: 'documento_archivo_id', type: 'uuid' },
    estado: { type: 'varchar', length: 15 },
    recibidaEn: { name: 'recibida_en', type: 'date' },
    plazoDiasHabiles: { name: 'plazo_dias_habiles', type: 'smallint' },
    venceEn: { name: 'vence_en', type: 'date' },
    alerta50En: { name: 'alerta_50_en', type: 'date' },
    alerta80En: { name: 'alerta_80_en', type: 'date' },
    registradaPor: { name: 'registrada_por', type: 'uuid', nullable: true },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
    modificadoEn: { name: 'modificado_en', type: 'timestamptz', nullable: true },
    version: { type: 'integer' },
    atencionIniciadaEn: { name: 'atencion_iniciada_en', type: 'timestamptz', nullable: true },
    decision: { type: 'varchar', length: 16, nullable: true },
    fundamento: { type: 'varchar', length: 2000, nullable: true },
    decididaEn: { name: 'decidida_en', type: 'timestamptz', nullable: true },
    decididaPor: { name: 'decidida_por', type: 'uuid', nullable: true },
    ejecutadaEn: { name: 'ejecutada_en', type: 'timestamptz', nullable: true },
    prorrogada: { type: 'boolean' },
    prorrogaJustificacion: { name: 'prorroga_justificacion', type: 'varchar', length: 2000, nullable: true },
    prorrogadaEn: { name: 'prorrogada_en', type: 'timestamptz', nullable: true },
    venceOriginalEn: { name: 'vence_original_en', type: 'date', nullable: true },
    respondidaEn: { name: 'respondida_en', type: 'date', nullable: true },
    compiladoArchivoId: { name: 'compilado_archivo_id', type: 'uuid', nullable: true },
  },
});

export interface FilaAlertaArco {
  solicitudId: string;
  umbral: number;
  emitidaEn: Date;
  tenantId: string;
}

export const AlertaArcoEntidad = new EntitySchema<FilaAlertaArco>({
  name: 'AlertaArco',
  schema: 'aud',
  tableName: 'alerta_arco',
  columns: {
    solicitudId: { name: 'solicitud_id', type: 'uuid', primary: true },
    umbral: { type: 'smallint', primary: true },
    emitidaEn: { name: 'emitida_en', type: 'timestamptz' },
    tenantId: { name: 'tenant_id', type: 'uuid' },
  },
});

export interface FilaContadorArco {
  tenantId: string;
  anio: number;
  ultimo: number;
}

export const ContadorArcoEntidad = new EntitySchema<FilaContadorArco>({
  name: 'ContadorArco',
  schema: 'aud',
  tableName: 'contador_arco',
  columns: {
    tenantId: { name: 'tenant_id', type: 'uuid', primary: true },
    anio: { type: 'smallint', primary: true },
    ultimo: { type: 'integer' },
  },
});

export interface FilaAporteArco {
  solicitudId: string;
  aportante: string;
  tenantId: string;
  estado: string;
  datos: Record<string, unknown> | null;
  aportadoEn: Date | null;
  intentos: number;
}

export const AporteArcoEntidad = new EntitySchema<FilaAporteArco>({
  name: 'AporteArco',
  schema: 'aud',
  tableName: 'aporte_arco',
  columns: {
    solicitudId: { name: 'solicitud_id', type: 'uuid', primary: true },
    aportante: { type: 'varchar', length: 40, primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    estado: { type: 'varchar', length: 10 },
    datos: { type: 'jsonb', nullable: true },
    aportadoEn: { name: 'aportado_en', type: 'timestamptz', nullable: true },
    intentos: { type: 'smallint' },
  },
});

export interface FilaCancelacionArco {
  solicitudId: string;
  ejecutor: string;
  tenantId: string;
  resultado: string;
  detalle: Record<string, number> | null;
  ejecutadoEn: Date | null;
  intentos: number;
}

export const CancelacionArcoEntidad = new EntitySchema<FilaCancelacionArco>({
  name: 'CancelacionArco',
  schema: 'aud',
  tableName: 'cancelacion_arco',
  columns: {
    solicitudId: { name: 'solicitud_id', type: 'uuid', primary: true },
    ejecutor: { type: 'varchar', length: 40, primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    resultado: { type: 'varchar', length: 16 },
    detalle: { type: 'jsonb', nullable: true },
    ejecutadoEn: { name: 'ejecutado_en', type: 'timestamptz', nullable: true },
    intentos: { type: 'smallint' },
  },
});

export const ENTIDADES_ARCO = [SolicitudArcoEntidad, AlertaArcoEntidad, ContadorArcoEntidad, AporteArcoEntidad, CancelacionArcoEntidad];
