import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AlsTenantContext, InMemoryEventSchemaValidator, KernelInfraModule, SystemClock, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { EntregarComprobante } from '../src/application/entregar-comprobante.js';
import { ComprobanteNoEncontradoError } from '../src/domain/errores.js';
import { RepositorioComprobantesTypeOrm } from '../src/infrastructure/typeorm/comprobantes.repositorio.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { RepositorioEntregasTypeOrm } from '../src/infrastructure/typeorm/entregas.repositorio.js';
import { AuditoriaMemoria, SIN_LOGO_NI_CONTACTO } from './support/dobles.js';
import { NotificacionesMemoria, RepresentacionFalsa } from './support/dobles-entrega.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

interface FilaCruda {
  [columna: string]: unknown;
}

describeConDb('Entrega del comprobante con TypeORM y fe.entrega (spec 59, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let notificaciones: NotificacionesMemoria;
  let caso: EntregarComprobante;
  const usuario = uuidV7();
  const tenantA = uuidV7();
  const tenantB = uuidV7();
  const empresaA = uuidV7();
  const sucursalA = uuidV7();
  const emisorA = uuidV7();
  const factura = uuidV7();
  const pendiente = uuidV7();
  const sufijo = randomBytes(4).toString('hex');

  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: usuario }, trabajo);
  const crudo = (consulta: string, parametros: unknown[] = []): Promise<FilaCruda[]> => dataSource.query(consulta, parametros);
  const entregasDe = (comprobanteId: string) =>
    crudo('SELECT tenant_id, origen, destino_hash, con_xml, solicitado_por FROM fe.entrega WHERE comprobante_id = $1 ORDER BY creado_en, origen', [comprobanteId]);

  async function insertarFactura(id: string, numero: number, estado: string): Promise<void> {
    await crudo(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, adquirente_correo, regimen_igv, tasa_igv,
                                   total_gravado, total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES ($1, $2, $3, $4, $5, '01', 'F001', $6, '2026-11-28', 'PEN', 'CONTADO', 'RUC', '20100070970', 'COMERCIAL ANDINA SAC',
               'contabilidad@andina.pe', 'GENERAL', 0.18, 100.00, 0, 0, 18.00, 118.00, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('a', 64))`,
      [id, tenantA, empresaA, sucursalA, emisorA, numero],
    );
    await crudo(
      `INSERT INTO fe.comprobante_linea (comprobante_id, tenant_id, orden, codigo, descripcion, unidad, cantidad, valor_unitario,
                                         afectacion_igv, valor_venta, igv, precio_unitario)
       VALUES ($1, $2, 1, 'P-1', 'Catering', 'ZZ', 1, 100, '10', 100.00, 18.00, 118)`,
      [id, tenantA],
    );
    if (estado === 'PENDIENTE_ENVIO') return;
    await crudo(`UPDATE fe.comprobante SET estado = $2, version = 2, respondido_en = now(), xml_archivo_id = gen_random_uuid() WHERE id = $1`, [id, estado]);
  }

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $3, 'FE A', 'ACTIVO', 1), ($2, $4, 'FE B', 'ACTIVO', 1)`, [
      tenantA,
      tenantB,
      `entrega-a-${sufijo}`,
      `entrega-b-${sufijo}`,
    ]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20601234561', 'FE A SAC', 1)`, [empresaA, tenantA]);
    await crudo(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, 'PRI', 'Principal A', '0000', true, 1)`,
      [sucursalA, tenantA, empresaA],
    );
    await crudo(`INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES ($1, $2, $3, 'SIMULADO', $4, 'VERIFICADO')`, [
      emisorA,
      tenantA,
      empresaA,
      usuario,
    ]);
    await insertarFactura(factura, 100, 'ACEPTADO');
    await insertarFactura(pendiente, 101, 'PENDIENTE_ENVIO');

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    notificaciones = new NotificacionesMemoria(contexto);
    caso = new EntregarComprobante({
      unidadDeTrabajo,
      contexto,
      reloj: new SystemClock(),
      ids: { next: uuidV7 },
      comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
      empresas: {
        obtener: (id) =>
          Promise.resolve({ id, ruc: '20601234561', activa: true, razonSocial: 'FE A SAC', nombreComercial: null, domicilioFiscal: null, ubigeo: null, ...SIN_LOGO_NI_CONTACTO }),
      },
      representacion: new RepresentacionFalsa(),
      notificaciones,
      entregas: new RepositorioEntregasTypeOrm(unidadDeTrabajo, contexto),
      auditoria: new AuditoriaMemoria(),
      informar: () => undefined,
      avisar: () => undefined,
    });
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('TR-CA-157 y TR-RNF-008: el mismo cpe.aceptado dos veces deja una sola fila en fe.entrega, con el hash y con_xml', async () => {
    const eventId = uuidV7();

    await enTenant(tenantA, () => caso.automatica({ eventId, comprobanteId: factura }));
    await enTenant(tenantA, () => caso.automatica({ eventId, comprobanteId: factura }));

    expect(await entregasDe(factura)).toEqual([
      { tenant_id: tenantA, origen: 'AUTOMATICA', destino_hash: 'sha256:contabilidad@andina.pe', con_xml: true, solicitado_por: null },
    ]);
  });

  it('el reenvío con correo registra una entrega MANUAL con el solicitante y no cambia fe.comprobante', async () => {
    const antes = await crudo('SELECT adquirente_correo, version FROM fe.comprobante WHERE id = $1', [factura]);

    const entrega = await enTenant(tenantA, () => caso.manual(factura, { correo: 'caja@andina.pe', claveIdempotencia: uuidV7() }));

    expect(entrega.estado).toBe('ENCOLADO');
    expect((await entregasDe(factura)).at(-1)).toEqual({
      tenant_id: tenantA,
      origen: 'MANUAL',
      destino_hash: 'sha256:caja@andina.pe',
      con_xml: true,
      solicitado_por: usuario,
    });
    expect(await crudo('SELECT adquirente_correo, version FROM fe.comprobante WHERE id = $1', [factura])).toEqual(antes);
  });

  it('un comprobante pendiente no se entrega: sin fila', async () => {
    await enTenant(tenantA, () => caso.automatica({ eventId: uuidV7(), comprobanteId: pendiente }));

    expect(await entregasDe(pendiente)).toEqual([]);
  });

  it('TR-RNF-010: otro tenant no encuentra el comprobante y no deja entregas (la RLS de fe.entrega la prueba 02e_fe_entrega.test.sql)', async () => {
    const antes = (await entregasDe(factura)).length;

    await expect(enTenant(tenantB, () => caso.automatica({ eventId: uuidV7(), comprobanteId: factura }))).rejects.toThrow(ComprobanteNoEncontradoError);

    expect(await entregasDe(factura)).toHaveLength(antes);
  });
});
