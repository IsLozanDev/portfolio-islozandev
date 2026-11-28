import { EntitySchema } from 'typeorm';

// Mapeo ORM de fe.representacion (01z_fe_representacion, spec 53). Sin synchronize.

export interface FilaRepresentacion {
  tenantId: string;
  comprobanteId: string;
  formato: string;
  huella: string;
  archivoId: string;
  generadoEn: Date;
  version: number;
}

export const RepresentacionEntidad = new EntitySchema<FilaRepresentacion>({
  name: 'RepresentacionFe',
  schema: 'fe',
  tableName: 'representacion',
  columns: {
    tenantId: { name: 'tenant_id', type: 'uuid', primary: true },
    comprobanteId: { name: 'comprobante_id', type: 'uuid', primary: true },
    formato: { type: 'varchar', length: 8, primary: true },
    huella: { type: 'char', length: 64 },
    archivoId: { name: 'archivo_id', type: 'uuid' },
    generadoEn: { name: 'generado_en', type: 'timestamptz' },
    version: { type: 'integer' },
  },
});
