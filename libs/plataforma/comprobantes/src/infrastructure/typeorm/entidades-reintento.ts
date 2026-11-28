import { EntitySchema } from 'typeorm';

// Mapeo ORM de fe.reintento_envio (02f_fe_reintentos, spec 56). Sin synchronize.

export interface FilaReintentoEnvio {
  comprobanteId: string;
  tenantId: string;
  estado: string;
  intentos: number;
  ultimoResultado: string;
  proximoIntentoEn: Date;
  venceEnvioEn: Date;
  vencido: boolean;
  alertadoEn: Date | null;
  version: number;
  creadoEn: Date;
  modificadoEn: Date | null;
}

export const ReintentoEnvioEntidad = new EntitySchema<FilaReintentoEnvio>({
  name: 'ReintentoEnvioFe',
  schema: 'fe',
  tableName: 'reintento_envio',
  columns: {
    comprobanteId: { name: 'comprobante_id', type: 'uuid', primary: true },
    tenantId: { name: 'tenant_id', type: 'uuid' },
    estado: { type: 'varchar', length: 10 },
    intentos: { type: 'smallint' },
    ultimoResultado: { name: 'ultimo_resultado', type: 'varchar', length: 26 },
    proximoIntentoEn: { name: 'proximo_intento_en', type: 'timestamptz' },
    venceEnvioEn: { name: 'vence_envio_en', type: 'timestamptz' },
    vencido: { type: 'boolean' },
    alertadoEn: { name: 'alertado_en', type: 'timestamptz', nullable: true },
    version: { type: 'integer' },
    creadoEn: { name: 'creado_en', type: 'timestamptz' },
    modificadoEn: { name: 'modificado_en', type: 'timestamptz', nullable: true },
  },
});
