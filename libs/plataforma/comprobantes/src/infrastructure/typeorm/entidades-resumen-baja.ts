import { EntitySchema, type EntitySchemaColumnOptions } from 'typeorm';

// Mapeo ORM de fe.resumen_diario, fe.resumen_item, fe.comunicacion_baja y fe.solicitud_baja (02j_fe_resumen_baja,
// spec 55). Sin synchronize.

/** Las columnas de envío que comparten el resumen diario y la comunicación de baja. */
export interface FilaEnvioAsincrono {
  id: string;
  tenantId: string;
  empresaId: string;
  emisorId: string;
  /** `date`: texto `YYYY-MM-DD`. */
  fechaEmision: string;
  fechaGeneracion: string;
  correlativo: number;
  identificador: string;
  estado: string;
  ticket: string | null;
  xmlArchivoId: string | null;
  cdrArchivoId: string | null;
  codigoRespuesta: string | null;
  descripcionRespuesta: string | null;
  enviadoEn: Date | null;
  respondidoEn: Date | null;
  creadoEn: Date;
  version: number;
}

export interface FilaResumenItem {
  resumenId: string;
  comprobanteId: string;
  tenantId: string;
  accion: string;
}

export interface FilaSolicitudBaja {
  id: string;
  tenantId: string;
  comprobanteId: string;
  motivo: string;
  via: string;
  estado: string;
  comunicacionBajaId: string | null;
  resumenId: string | null;
  solicitadoPor: string | null;
  solicitadoEn: Date;
  version: number;
}

const COLUMNAS_ENVIO_ASINCRONO: Record<keyof FilaEnvioAsincrono, EntitySchemaColumnOptions> = {
  id: { type: 'uuid', primary: true },
  tenantId: { name: 'tenant_id', type: 'uuid' },
  empresaId: { name: 'empresa_id', type: 'uuid' },
  emisorId: { name: 'emisor_id', type: 'uuid' },
  fechaEmision: { name: 'fecha_emision', type: 'date' },
  fechaGeneracion: { name: 'fecha_generacion', type: 'date' },
  correlativo: { type: 'integer' },
  identificador: { type: 'varchar', length: 20 },
  estado: { type: 'varchar', length: 10 },
  ticket: { type: 'varchar', length: 50, nullable: true },
  xmlArchivoId: { name: 'xml_archivo_id', type: 'uuid', nullable: true },
  cdrArchivoId: { name: 'cdr_archivo_id', type: 'uuid', nullable: true },
  codigoRespuesta: { name: 'codigo_respuesta', type: 'varchar', length: 10, nullable: true },
  descripcionRespuesta: { name: 'descripcion_respuesta', type: 'varchar', length: 500, nullable: true },
  enviadoEn: { name: 'enviado_en', type: 'timestamptz', nullable: true },
  respondidoEn: { name: 'respondido_en', type: 'timestamptz', nullable: true },
  creadoEn: { name: 'creado_en', type: 'timestamptz' },
  version: { type: 'integer' },
};

export const ResumenDiarioEntidad = new EntitySchema<FilaEnvioAsincrono>({
  name: 'ResumenDiarioFe',
  schema: 'fe',
  tableName: 'resumen_diario',
  columns: COLUMNAS_ENVIO_ASINCRONO,
});

export const ComunicacionBajaEntidad = new EntitySchema<FilaEnvioAsincrono>({
  name: 'ComunicacionBajaFe',
  schema: 'fe',
  tableName: 'comunicacion_baja',
  columns: COLUMNAS_ENVIO_ASINCRONO,
});

export const ResumenItemEntidad = new EntitySchema<FilaResumenItem>({
  name: 'ResumenItemFe',
  schema: 'fe',
  tableName: 'resumen_item',
  columns: {
    resumenId: { name: 'resumen_id', type: 'uuid', primary: true },
    comprobanteId: { name: 'comprobante_id', type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    accion: { type: 'varchar', length: 10 },
  },
});

export const SolicitudBajaEntidad = new EntitySchema<FilaSolicitudBaja>({
  name: 'SolicitudBajaFe',
  schema: 'fe',
  tableName: 'solicitud_baja',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    comprobanteId: { name: 'comprobante_id', type: 'uuid' },
    motivo: { type: 'varchar', length: 100 },
    via: { type: 'varchar', length: 7 },
    estado: { type: 'varchar', length: 10 },
    comunicacionBajaId: { name: 'comunicacion_baja_id', type: 'uuid', nullable: true },
    resumenId: { name: 'resumen_id', type: 'uuid', nullable: true },
    solicitadoPor: { name: 'solicitado_por', type: 'uuid', nullable: true },
    solicitadoEn: { name: 'solicitado_en', type: 'timestamptz' },
    version: { type: 'integer' },
  },
});
