import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AlsTenantContext, InMemoryEventSchemaValidator, KernelInfraModule, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { ContarComprobantesDeAdquirente } from '../src/application/contar-comprobantes-de-adquirente.js';
import { ComprobantesDeAdquirenteTypeOrm } from '../src/infrastructure/typeorm/comprobantes-de-adquirente.typeorm.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const DNI_TITULAR = '45781236';

interface Adquirente {
  tipoDoc: string;
  numero: string;
  personaId?: string;
}

describeConDb('Conteo de comprobantes del adquirente con TypeORM (spec 68, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let conteo: ContarComprobantesDeAdquirente;
  const sufijo = randomBytes(4).toString('hex');

  const crudo = (consulta: string, parametros: unknown[] = []): Promise<unknown[]> => dataSource.query(consulta, parametros);

  /** Un tenant con su empresa, sucursal y emisor, y un comprobante por adquirente. */
  async function sembrar(codigo: string, adquirentes: readonly Adquirente[]): Promise<string> {
    const tenantId = uuidV7();
    const [empresa, sucursal, emisor] = [uuidV7(), uuidV7(), uuidV7()];
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, 'FE ARCO', 'ACTIVO', 1)`, [tenantId, codigo]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20601234561', 'FE ARCO SAC', 1)`, [empresa, tenantId]);
    await crudo(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, 'PRI', 'PRI', '0000', true, 1)`,
      [sucursal, tenantId, empresa],
    );
    await crudo(`INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES ($1, $2, $3, 'SIMULADO', gen_random_uuid(), 'VERIFICADO')`, [
      emisor,
      tenantId,
      empresa,
    ]);
    for (const [indice, adquirente] of adquirentes.entries()) {
      await crudo(
        `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                     adquirente_tipo_doc, adquirente_numero, adquirente_nombre, adquirente_persona_id, regimen_igv, tasa_igv,
                                     total_gravado, total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
         VALUES ($1, $2, $3, $4, $5, '03', 'B001', $6, '2026-12-20', 'PEN', 'CONTADO', $7, $8, 'Juana Quispe', $9, 'GENERAL', 0.18,
                 100, 0, 0, 18, 118, 'ACEPTADO', gen_random_uuid(), repeat('a', 64))`,
        [uuidV7(), tenantId, empresa, sucursal, emisor, indice + 1, adquirente.tipoDoc, adquirente.numero, adquirente.personaId ?? null],
      );
    }
    return tenantId;
  }

  const contar = (tenantId: string, personaId: string | null) =>
    contexto.run({ tenantId }, () => conteo.contarComprobantesDeAdquirente({ personaId, tipoDocumento: 'DNI', numero: DNI_TITULAR }));

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    const unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    conteo = new ContarComprobantesDeAdquirente({ unidadDeTrabajo, lectura: new ComprobantesDeAdquirenteTypeOrm(unidadDeTrabajo, contexto) });
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('TR-CA-221 adaptado: cuenta por documento o por persona, solo del tenant, y no cambia ningún comprobante', async () => {
    const titular = uuidV7();
    const tenantId = await sembrar(`arco-a-${sufijo}`, [
      { tipoDoc: 'DNI', numero: DNI_TITULAR },
      { tipoDoc: 'DNI', numero: DNI_TITULAR, personaId: titular },
      { tipoDoc: 'DOC_0', numero: '0', personaId: titular },
      { tipoDoc: 'DNI', numero: '40000001' },
      { tipoDoc: 'RUC', numero: DNI_TITULAR },
    ]);
    const otroTenant = await sembrar(`arco-b-${sufijo}`, [{ tipoDoc: 'DNI', numero: DNI_TITULAR, personaId: titular }]);
    const antes = await crudo('SELECT * FROM fe.comprobante WHERE tenant_id = $1 ORDER BY numero', [tenantId]);

    expect(await contar(tenantId, titular)).toBe(3);
    expect(await contar(tenantId, null)).toBe(2);
    expect(await contar(otroTenant, null)).toBe(1);
    expect(await crudo('SELECT * FROM fe.comprobante WHERE tenant_id = $1 ORDER BY numero', [tenantId])).toEqual(antes);
  });

  it('sin comprobantes del titular cuenta cero', async () => {
    const tenantId = await sembrar(`arco-c-${sufijo}`, [{ tipoDoc: 'DNI', numero: '40000001' }]);

    expect(await contar(tenantId, uuidV7())).toBe(0);
  });
});
