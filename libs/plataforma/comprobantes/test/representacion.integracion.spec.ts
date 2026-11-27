import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AlsTenantContext, InMemoryEventSchemaValidator, KernelInfraModule, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { ObtenerRepresentacion } from '../src/application/representacion/obtener-representacion.js';
import { ComprobanteNoEncontradoError } from '../src/domain/errores.js';
import { RepositorioComprobantesTypeOrm } from '../src/infrastructure/typeorm/comprobantes.repositorio.js';
import { RepositorioEmisoresTypeOrm } from '../src/infrastructure/typeorm/emisores.repositorio.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { RepositorioRepresentacionesTypeOrm } from '../src/infrastructure/typeorm/representaciones.repositorio.js';
import { ArchivosRepresentacionMemoria, GeneradorEspia } from './support/dobles-representacion.js';
import { SIN_LOGO_NI_CONTACTO } from './support/dobles.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const HASH = 'qZyB0E1Yx3cH4kq0xU1n8Yp3m6Q=';

interface FilaCruda {
  [columna: string]: unknown;
}

describeConDb('Representación impresa con TypeORM y fe.representacion (spec 53, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let generador: GeneradorEspia;
  let archivos: ArchivosRepresentacionMemoria;
  let caso: ObtenerRepresentacion;
  const usuario = uuidV7();
  const tenantA = uuidV7();
  const tenantB = uuidV7();
  const empresaA = uuidV7();
  const sucursalA = uuidV7();
  const emisorA = uuidV7();
  const boleta = uuidV7();
  const sufijo = randomBytes(4).toString('hex');

  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: usuario }, trabajo);
  const crudo = (consulta: string, parametros: unknown[] = []): Promise<FilaCruda[]> => dataSource.query(consulta, parametros);
  const filasDe = (comprobanteId: string) =>
    crudo('SELECT tenant_id, formato, archivo_id, version FROM fe.representacion WHERE comprobante_id = $1 ORDER BY formato', [comprobanteId]);

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $3, 'FE A', 'ACTIVO', 1), ($2, $4, 'FE B', 'ACTIVO', 1)`, [
      tenantA,
      tenantB,
      `repr-a-${sufijo}`,
      `repr-b-${sufijo}`,
    ]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20601234561', 'FE A SAC', 1)`, [empresaA, tenantA]);
    await crudo(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, 'PRI', 'Principal A', '0000', true, 1)`,
      [sucursalA, tenantA, empresaA],
    );
    await crudo(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado, leyenda_pie)
       VALUES ($1, $2, $3, 'SIMULADO', $4, 'VERIFICADO', 'Gracias por su preferencia')`,
      [emisorA, tenantA, empresaA, usuario],
    );
    await crudo(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       VALUES ($1, $2, $3, $4, $5, '03', 'B002', 125, '2026-11-25', 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18,
               100.00, 0, 0, 18.00, 118.00, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('a', 64))`,
      [boleta, tenantA, empresaA, sucursalA, emisorA],
    );
    await crudo(
      `INSERT INTO fe.comprobante_linea (comprobante_id, tenant_id, orden, codigo, descripcion, unidad, cantidad, valor_unitario,
                                         afectacion_igv, valor_venta, igv, precio_unitario)
       VALUES ($1, $2, 1, 'P-1', 'Lomo saltado', 'NIU', 1, 100, '10', 100.00, 18.00, 118)`,
      [boleta, tenantA],
    );

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    generador = new GeneradorEspia();
    archivos = new ArchivosRepresentacionMemoria();
    caso = new ObtenerRepresentacion({
      unidadDeTrabajo,
      comprobantes: new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto),
      emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
      empresas: {
        obtener: (id) =>
          Promise.resolve({ id, ruc: '20601234561', activa: true, razonSocial: 'FE A SAC', nombreComercial: null, domicilioFiscal: 'AV. LARCO 123', ubigeo: '150122', ...SIN_LOGO_NI_CONTACTO }),
      },
      catalogos: { codigoSunatTipoDocumento: () => Promise.resolve('0') },
      representaciones: new RepositorioRepresentacionesTypeOrm(unidadDeTrabajo, contexto),
      archivos,
      generador,
      avisar: () => undefined,
    });
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('el segundo pedido con la misma huella usa el PDF guardado: el generador se llama una vez y la fila sigue en la versión 1', async () => {
    await enTenant(tenantA, () => caso.ejecutar(boleta, 'TICKET80'));
    const segundo = await enTenant(tenantA, () => caso.ejecutar(boleta, 'TICKET80'));

    expect(generador.generadas).toHaveLength(1);
    expect(segundo).toMatchObject({ formato: 'TICKET80', nombre: 'B002-00000125.pdf' });
    expect(await filasDe(boleta)).toEqual([{ tenant_id: tenantA, formato: 'TICKET80', archivo_id: archivos.guardados[0].archivoId, version: 1 }]);
    expect(generador.ultima?.leyendas.at(-1)).toBe('Gracias por su preferencia');
  });

  it('llega el hash del 52: el siguiente pedido regenera y reemplaza la fila (versión 2, archivo nuevo)', async () => {
    await crudo(`UPDATE fe.comprobante SET estado = 'ACEPTADO', hash = $2, version = 2, respondido_en = now() WHERE id = $1`, [boleta, HASH]);

    await enTenant(tenantA, () => caso.ejecutar(boleta, 'TICKET80'));

    expect(generador.generadas).toHaveLength(2);
    expect(generador.ultima?.cadenaQr).toBe(`20601234561|03|B002|00000125|18.00|118.00|2026-11-25|||${HASH}`);
    expect(await filasDe(boleta)).toEqual([{ tenant_id: tenantA, formato: 'TICKET80', archivo_id: archivos.guardados[1].archivoId, version: 2 }]);
  });

  it('TR-RNF-010: otro tenant → ComprobanteNoEncontradoError, sin fila ni PDF', async () => {
    const generadasAntes = generador.generadas.length;

    await expect(enTenant(tenantB, () => caso.ejecutar(boleta, 'A4'))).rejects.toThrow(ComprobanteNoEncontradoError);

    expect(generador.generadas).toHaveLength(generadasAntes);
    expect((await filasDe(boleta)).map((fila) => fila.tenant_id)).toEqual([tenantA]);
    const repositorio = new RepositorioRepresentacionesTypeOrm(unidadDeTrabajo, contexto);
    expect(await enTenant(tenantB, () => unidadDeTrabajo.run(() => repositorio.obtener(boleta, 'TICKET80')))).toBeNull();
  });
});
