import { EntitySchema } from 'typeorm';

// Mapeo ORM de fe.entrega (02e_fe_entrega, spec 59). Sin synchronize.

export interface FilaEntrega {
  id: string;
  tenantId: string;
  comprobanteId: string;
  mensajeId: string;
  origen: string;
  destinoHash: string;
  conXml: boolean;
  solicitadoPor: string | null;
  creadoEn: Date;
}

export const EntregaEntidad = new EntitySchema<FilaEntrega>({
  name: 'EntregaFe',
  schema: 'fe',
  tableName: 'entrega',
  columns: {
    id: { type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    comprobanteId: { name: 'comprobante_id', type: 'uuid' },
    mensajeId: { name: 'mensaje_id', type: 'uuid' },
    origen: { type: 'varchar', length: 10 },
    destinoHash: { name: 'destino_hash', type: 'varchar', length: 80 },
    conXml: { name: 'con_xml', type: 'boolean' },
    solicitadoPor: { name: 'solicitado_por', type: 'uuid', nullable: true },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
  },
});
