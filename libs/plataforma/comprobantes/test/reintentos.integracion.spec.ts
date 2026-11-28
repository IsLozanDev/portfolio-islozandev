import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConflictError } from '@vitrina/plataforma/kernel';
import { AlsTenantContext, InMemoryEventSchemaValidator, KernelInfraModule, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { ReintentoEnvio } from '../src/domain/reintento/reintento-envio.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { ReintentosEntreTenantsSql } from '../src/infrastructure/typeorm/reintentos-entre-tenants.sql.js';
import { RepositorioReintentosTypeOrm } from '../src/infrastructure/typeorm/reintentos.repositorio.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const LIMITE = 500;

describeConDb('Calendario de reintentos con TypeORM y fe.reintento_envio (spec 56, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let repositorio: RepositorioReintentosTypeOrm;
  const ahora = new Date();
  const tenantA = uuidV7();
  const tenantB = uuidV7();
  const comprobantesA = [uuidV7(), uuidV7(), uuidV7()];
  const comprobanteB = uuidV7();
  const sufijo = randomBytes(4).toString('hex');

  const crudo = (consulta: string, parametros: unknown[] = []): Promise<unknown[]> => dataSource.query(consulta, parametros);
  const enTransaccion = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: uuidV7() }, () => unidadDeTrabajo.run(trabajo));
  const despues = (milisegundos: number) => new Date(ahora.getTime() + milisegundos);
  const iniciar = (comprobanteId: string, tenantId: string, resultado: 'ERROR_TECNICO' | 'NO_ENVIADO', venceEnvioEn: Date, desde = ahora) =>
    ReintentoEnvio.iniciar({ comprobanteId, tenantId, resultado, venceEnvioEn }, desde);

  async function sembrarTenant(tenantId: string, codigo: string, comprobantes: string[]): Promise<void> {
    const empresa = uuidV7();
    const sucursal = uuidV7();
    const emisor = uuidV7();
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, 'FE reintentos', 'ACTIVO', 1)`, [tenantId, codigo]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20601234561', 'FE reintentos SAC', 1)`, [empresa, tenantId]);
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
    for (const [indice, comprobanteId] of comprobantes.entries()) {
      await crudo(
        `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                     adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                     total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
         VALUES ($1, $2, $3, $4, $5, '03', 'B001', $6, '2026-11-28', 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18,
                 10, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('a', 64))`,
        [comprobanteId, tenantId, empresa, sucursal, emisor, indice + 1],
      );
    }
  }

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();
    await sembrarTenant(tenantA, `reintentos-a-${sufijo}`, comprobantesA);
    await sembrarTenant(tenantB, `reintentos-b-${sufijo}`, [comprobanteB]);

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    repositorio = new RepositorioReintentosTypeOrm(unidadDeTrabajo, contexto, new ReintentosEntreTenantsSql(dataSource));
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('inserta el calendario y lo relee igual, solo en su tenant', async () => {
    const [primero] = comprobantesA;
    const nuevo = iniciar(primero, tenantA, 'ERROR_TECNICO', despues(3 * 24 * HORA), despues(-10 * MINUTO));
    await enTransaccion(tenantA, () => repositorio.guardar(nuevo, null));

    const leido = await enTransaccion(tenantA, () => repositorio.porComprobante(primero));
    expect(leido?.datos).toEqual(nuevo.datos);
    expect(await enTransaccion(tenantB, () => repositorio.porComprobante(primero))).toBeNull();
  });

  it('actualiza con bloqueo optimista: una versión vieja o un segundo alta chocan', async () => {
    const [primero] = comprobantesA;
    const leido = await enTransaccion(tenantA, () => repositorio.porComprobante(primero));
    if (!leido) throw new Error('el reintento debía existir');
    const versionLeida = leido.datos.version;
    leido.registrarFallo('ERROR_TECNICO', despues(-9 * MINUTO));
    await enTransaccion(tenantA, () => repositorio.guardar(leido, versionLeida));

    const releido = await enTransaccion(tenantA, () => repositorio.porComprobante(primero));
    expect(releido?.datos).toMatchObject({ intentos: 2, version: versionLeida + 1 });

    leido.registrarFallo('ERROR_TECNICO', despues(-8 * MINUTO));
    await expect(enTransaccion(tenantA, () => repositorio.guardar(leido, versionLeida))).rejects.toBeInstanceOf(ConflictError);
    const duplicado = iniciar(primero, tenantA, 'NO_ENVIADO', despues(HORA));
    await expect(enTransaccion(tenantA, () => repositorio.guardar(duplicado, null))).rejects.toBeInstanceOf(ConflictError);
  });

  it('otro tenant no actualiza el reintento ajeno', async () => {
    const [primero] = comprobantesA;
    const deA = await enTransaccion(tenantA, () => repositorio.porComprobante(primero));
    if (!deA) throw new Error('el reintento debía existir');
    const versionLeida = deA.datos.version;
    deA.resolver(ahora);
    await expect(enTransaccion(tenantB, () => repositorio.guardar(deA, versionLeida))).rejects.toBeInstanceOf(ConflictError);
    expect((await enTransaccion(tenantA, () => repositorio.porComprobante(primero)))?.datos.estado).toBe('PENDIENTE');
  });

  it('debidos y porAlertar leen de los dos tenants solo los PENDIENTE que tocan', async () => {
    const [primero, segundo, tercero] = comprobantesA;
    // segundo: próximo intento en una hora y plazo en 12 h; tercero: debido, pero RESUELTO.
    await enTransaccion(tenantA, () => repositorio.guardar(iniciar(segundo, tenantA, 'NO_ENVIADO', despues(12 * HORA)), null));
    const resuelto = iniciar(tercero, tenantA, 'ERROR_TECNICO', despues(-HORA), despues(-HORA));
    await enTransaccion(tenantA, () => repositorio.guardar(resuelto, null));
    resuelto.resolver(despues(-HORA));
    await enTransaccion(tenantA, () => repositorio.guardar(resuelto, resuelto.datos.version - 1));
    await enTransaccion(tenantB, () => repositorio.guardar(iniciar(comprobanteB, tenantB, 'ERROR_TECNICO', despues(2 * 24 * HORA), despues(-30 * MINUTO)), null));

    const debidos = await repositorio.debidos(ahora, LIMITE);
    expect(debidos).toEqual([
      { comprobanteId: comprobanteB, tenantId: tenantB, intentos: 1 },
      { comprobanteId: primero, tenantId: tenantA, intentos: 2 },
    ]);
    expect(await repositorio.debidos(ahora, 1)).toHaveLength(1);

    expect(await repositorio.porAlertar(ahora, LIMITE)).toEqual([{ comprobanteId: segundo, tenantId: tenantA, intentos: 1 }]);
    expect((await repositorio.porAlertar(despues(2 * 24 * HORA), LIMITE)).map((debido) => debido.comprobanteId)).toEqual([segundo, comprobanteB, primero]);
  });

  it('una alerta marcada sale de porAlertar', async () => {
    const [, segundo] = comprobantesA;
    const reintento = await enTransaccion(tenantA, () => repositorio.porComprobante(segundo));
    if (!reintento) throw new Error('el reintento debía existir');
    const versionLeida = reintento.datos.version;
    reintento.marcarAlertado(ahora);
    await enTransaccion(tenantA, () => repositorio.guardar(reintento, versionLeida));

    expect(await repositorio.porAlertar(ahora, LIMITE)).toEqual([]);
  });
});
