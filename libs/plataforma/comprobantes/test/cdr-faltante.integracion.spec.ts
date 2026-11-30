import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AlsTenantContext, InMemoryEventSchemaValidator, KernelInfraModule, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { Comprobante } from '../src/domain/comprobante/comprobante.js';
import { nuevoIntento } from '../src/domain/envio/intento-envio.js';
import { ComprobantesSinCdrSql } from '../src/infrastructure/typeorm/comprobantes-sin-cdr.sql.js';
import { RepositorioComprobantesTypeOrm } from '../src/infrastructure/typeorm/comprobantes.repositorio.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { RepositorioEnviosTypeOrm } from '../src/infrastructure/typeorm/envios.repositorio.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const MINUTO = 60_000;
const LIMITE = 100;
const VIOLACION_RESTRICCION = '23001';

describeConDb('CDR faltante con TypeORM y fe.comprobantes_sin_cdr (spec 56b, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let comprobantes: RepositorioComprobantesTypeOrm;
  let envios: RepositorioEnviosTypeOrm;
  const ahora = new Date();
  const tenantA = uuidV7();
  const tenantB = uuidV7();
  const aceptadoSinCdr = uuidV7();
  const rechazadoSinCdr = uuidV7();
  const aceptadoDeB = uuidV7();
  const sufijo = randomBytes(4).toString('hex');

  const crudo = (consulta: string, parametros: unknown[] = []): Promise<unknown[]> => dataSource.query(consulta, parametros);
  const enTransaccion = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: uuidV7() }, () => unidadDeTrabajo.run(trabajo));
  const antes = (milisegundos: number) => new Date(ahora.getTime() - milisegundos);

  async function sembrarTenant(tenantId: string, codigo: string, filas: { id: string; estado: string }[]): Promise<void> {
    const empresa = uuidV7();
    const sucursal = uuidV7();
    const emisor = uuidV7();
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, 'FE consulta CDR', 'ACTIVO', 1)`, [tenantId, codigo]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20601234561', 'FE consulta CDR SAC', 1)`, [empresa, tenantId]);
    await crudo(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, 'PRI', 'Principal', '0000', true, 1)`,
      [sucursal, tenantId, empresa],
    );
    await crudo(`INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES ($1, $2, $3, 'SIMULADO', gen_random_uuid(), 'VERIFICADO')`, [
      emisor,
      tenantId,
      empresa,
    ]);
    for (const [indice, { id, estado }] of filas.entries()) {
      await crudo(
        `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                     adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                     total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud,
                                     hash, codigo_respuesta, respondido_en)
         VALUES ($1, $2, $3, $4, $5, '03', 'B001', $6, '2026-11-28', 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18,
                 10, 0, 0, 1.80, 11.80, $7, gen_random_uuid(), repeat('a', 64), 'hash', '0', $8)`,
        [id, tenantId, empresa, sucursal, emisor, indice + 1, estado, antes((indice + 1) * 60 * MINUTO)],
      );
    }
  }

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();
    await sembrarTenant(tenantA, `consulta-cdr-a-${sufijo}`, [
      { id: aceptadoSinCdr, estado: 'ACEPTADO' },
      { id: rechazadoSinCdr, estado: 'RECHAZADO' },
    ]);
    await sembrarTenant(tenantB, `consulta-cdr-b-${sufijo}`, [{ id: aceptadoDeB, estado: 'ACEPTADO_CON_OBSERVACIONES' }]);

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    comprobantes = new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto);
    envios = new RepositorioEnviosTypeOrm(unidadDeTrabajo, contexto);
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('comprobantes_sin_cdr da los aceptados sin CDR de los dos tenants, sin el rechazado', async () => {
    const pendientes = await new ComprobantesSinCdrSql(dataSource).pendientes(antes(10 * MINUTO), LIMITE);

    expect(pendientes).toEqual(
      expect.arrayContaining([
        { comprobanteId: aceptadoSinCdr, tenantId: tenantA },
        { comprobanteId: aceptadoDeB, tenantId: tenantB },
      ]),
    );
    expect(pendientes.map((pendiente) => pendiente.comprobanteId)).not.toContain(rechazadoSinCdr);
  });

  it('fe.envio acepta YA_REGISTRADO y CONSULTA_CDR', async () => {
    await enTransaccion(tenantA, async () => {
      for (const resultado of ['YA_REGISTRADO', 'CONSULTA_CDR'] as const) {
        const intento = await envios.siguienteIntento(aceptadoSinCdr);
        await envios.registrar(
          nuevoIntento({ id: uuidV7(), tenantId: tenantA, comprobanteId: aceptadoSinCdr, intento, proveedor: 'SUNAT', resultado, codigo: null, descripcion: null, enviadoEn: ahora, duracionMs: 10 }),
        );
      }
    });

    expect(await crudo(`SELECT count(*)::int AS n FROM fe.envio WHERE comprobante_id = $1`, [aceptadoSinCdr])).toEqual([{ n: 2 }]);
  });

  it('actualizarCdr completa el CDR una vez; el trigger rechaza cambiarlo después', async () => {
    const cdrArchivoId = uuidV7();
    await enTransaccion(tenantA, async () => {
      const comprobante = await comprobantes.porId(aceptadoSinCdr);
      if (!comprobante) throw new Error('el comprobante debía existir');
      const versionLeida = comprobante.datos.version;
      comprobante.adjuntarCdrRecuperado(cdrArchivoId, ahora);
      await comprobantes.actualizarCdr(comprobante, versionLeida);
    });

    const releido = await enTransaccion(tenantA, () => comprobantes.porId(aceptadoSinCdr));
    expect(releido?.datos).toMatchObject({ estado: 'ACEPTADO', version: 2, respuesta: { cdrArchivoId, hash: 'hash' } });
    expect((await new ComprobantesSinCdrSql(dataSource).pendientes(ahora, LIMITE)).map((pendiente) => pendiente.comprobanteId)).not.toContain(aceptadoSinCdr);

    if (!releido?.datos.respuesta) throw new Error('el comprobante debía tener respuesta');
    const otroCdr = Comprobante.reconstituir({ ...releido.datos, version: 3, respuesta: { ...releido.datos.respuesta, cdrArchivoId: uuidV7() } });
    await expect(enTransaccion(tenantA, () => comprobantes.actualizarCdr(otroCdr, 2))).rejects.toMatchObject({ driverError: { code: VIOLACION_RESTRICCION } });
  });

  it('otro tenant no completa el CDR ajeno', async () => {
    const deB = await enTransaccion(tenantB, () => comprobantes.porId(aceptadoDeB));
    if (!deB) throw new Error('el comprobante debía existir');
    const versionLeida = deB.datos.version;
    deB.adjuntarCdrRecuperado(uuidV7(), ahora);

    await expect(enTransaccion(tenantA, () => comprobantes.actualizarCdr(deB, versionLeida))).rejects.toThrow('Otro barrido completó el CDR');
  });
});
