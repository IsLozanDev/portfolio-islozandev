import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AlsTenantContext, InMemoryEventSchemaValidator, KernelInfraModule, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import type { ComprobanteMonitor, FiltroMonitorResuelto } from '../src/application/ports/lectura-monitor.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { LecturaMonitorTypeOrm } from '../src/infrastructure/typeorm/lectura-monitor.typeorm.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const SEMANA = { fechaDesde: '2026-11-24', fechaHasta: '2026-11-30' };
const CODIGO_ALTERADO = '2335';
const DESCRIPCION_ALTERADO = 'El documento electrónico ingresado ha sido alterado';
const TODOS_LOS_LOTES = 2_500;

interface Sembrado {
  tenantId: string;
  principal: string;
  norte: string;
  rechazados: string[];
  pendienteVencido: string;
  aceptada: string;
}

/** Se insertan fuera de orden para ver que el detalle las ordena. */
const LINEAS_DESORDENADAS = [
  [3, 'Servicio de catering'],
  [1, 'Menú ejecutivo'],
  [2, 'Pisco sour'],
] as const;

describeConDb('Monitor de comprobantes con TypeORM (spec 57, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let lectura: LecturaMonitorTypeOrm;
  let tenantA: Sembrado;
  let tenantB: Sembrado;
  const sufijo = randomBytes(4).toString('hex');

  const crudo = (consulta: string, parametros: unknown[] = []): Promise<unknown[]> => dataSource.query(consulta, parametros);
  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: uuidV7() }, () => unidadDeTrabajo.run(trabajo));
  const ids = (comprobantes: ComprobanteMonitor[]) => comprobantes.map((comprobante) => comprobante.id);

  async function insertarComprobante(
    datos: { tenantId: string; empresa: string; sucursal: string; emisor: string },
    fila: { numero: number; fecha: string; estado: string; tipo?: string; serie?: string; codigo?: string; descripcion?: string },
  ): Promise<string> {
    const id = uuidV7();
    await crudo(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud,
                                   codigo_respuesta, descripcion_respuesta)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PEN', 'CONTADO', 'RUC', '20512345671', 'CLIENTE SAC', 'GENERAL', 0.18,
               100, 0, 0, 18, 118, $10, gen_random_uuid(), repeat('a', 64), $11, $12)`,
      [id, datos.tenantId, datos.empresa, datos.sucursal, datos.emisor, fila.tipo ?? '01', fila.serie ?? 'F001', fila.numero, fila.fecha, fila.estado, fila.codigo ?? null, fila.descripcion ?? null],
    );
    return id;
  }

  async function sembrar(codigo: string): Promise<Sembrado> {
    const tenantId = uuidV7();
    const empresa = uuidV7();
    const [principal, norte] = [uuidV7(), uuidV7()];
    const emisor = uuidV7();
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, 'FE monitor', 'ACTIVO', 1)`, [tenantId, codigo]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20601234561', 'FE monitor SAC', 1)`, [empresa, tenantId]);
    for (const [sucursal, codigoSucursal, establecimiento, esPrincipal] of [
      [principal, 'PRI', '0000', true],
      [norte, 'NOR', '0001', false],
    ] as const) {
      await crudo(
        `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
         VALUES ($1, $2, $3, $4, $4, $5, $6, 1)`,
        [sucursal, tenantId, empresa, codigoSucursal, establecimiento, esPrincipal],
      );
    }
    await crudo(`INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES ($1, $2, $3, 'SIMULADO', gen_random_uuid(), 'VERIFICADO')`, [
      emisor,
      tenantId,
      empresa,
    ]);
    const enPrincipal = { tenantId, empresa, sucursal: principal, emisor };
    const enNorte = { ...enPrincipal, sucursal: norte };
    const rechazo = { estado: 'RECHAZADO', codigo: CODIGO_ALTERADO, descripcion: DESCRIPCION_ALTERADO };
    const rechazados = [
      await insertarComprobante(enPrincipal, { numero: 1, fecha: '2026-11-24', ...rechazo }),
      await insertarComprobante(enPrincipal, { numero: 2, fecha: '2026-11-27', ...rechazo }),
      await insertarComprobante(enNorte, { numero: 3, fecha: '2026-11-30', serie: 'F002', ...rechazo }),
    ];
    const aceptada = await insertarComprobante(enPrincipal, { numero: 4, fecha: '2026-11-26', estado: 'ACEPTADO', codigo: '0' });
    for (const [orden, descripcion] of LINEAS_DESORDENADAS) {
      await crudo(
        `INSERT INTO fe.comprobante_linea (comprobante_id, tenant_id, orden, descripcion, unidad, cantidad, valor_unitario, afectacion_igv,
                                           valor_venta, igv, precio_unitario)
         VALUES ($1, $2, $3, $4, 'NIU', 2, 10, '10', 20, 3.60, 11.80)`,
        [aceptada, tenantId, orden, descripcion],
      );
    }
    await insertarComprobante(enPrincipal, { numero: 5, fecha: '2026-11-20', ...rechazo });
    await insertarComprobante(enPrincipal, { numero: 1, fecha: '2026-11-28', tipo: '03', serie: 'B001', estado: 'ACEPTADO' });
    const pendienteVencido = await insertarComprobante(enPrincipal, { numero: 6, fecha: '2026-11-25', estado: 'PENDIENTE_ENVIO' });
    for (const intento of [1, 2]) {
      await crudo(
        `INSERT INTO fe.envio (id, tenant_id, comprobante_id, intento, proveedor, resultado, enviado_en, duracion_ms)
         VALUES (gen_random_uuid(), $1, $2, $3, 'SIMULADO', 'ERROR_TECNICO', now() - make_interval(hours => $4), 30)`,
        [tenantId, pendienteVencido, intento, 10 - intento],
      );
    }
    await crudo(
      `INSERT INTO fe.reintento_envio (comprobante_id, tenant_id, estado, intentos, ultimo_resultado, proximo_intento_en, vence_envio_en, vencido)
       VALUES ($1, $2, 'PENDIENTE', 2, 'ERROR_TECNICO', now() + interval '1 hour', now() - interval '1 hour', true)`,
      [pendienteVencido, tenantId],
    );
    return { tenantId, principal, norte, rechazados, pendienteVencido, aceptada };
  }

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();
    tenantA = await sembrar(`monitor-a-${sufijo}`);
    tenantB = await sembrar(`monitor-b-${sufijo}`);

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    lectura = new LecturaMonitorTypeOrm(unidadDeTrabajo, contexto);
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('TR-CA-159: RECHAZADO en la semana trae los 3 del tenant con código y descripción, del más reciente al más antiguo', async () => {
    const { items, total } = await enTenant(tenantA.tenantId, () => lectura.listar({ ...SEMANA, estado: 'RECHAZADO' }, { pagina: 1, tamano: 20 }));

    expect(total).toBe(3);
    expect(ids(items)).toEqual([...tenantA.rechazados].reverse());
    expect(items[0]).toMatchObject({
      tipo: '01',
      serie: 'F002',
      numero: 3,
      fechaEmision: '2026-11-30',
      sucursalId: tenantA.norte,
      adquirente: { tipoDocumento: 'RUC', numero: '20512345671', nombre: 'CLIENTE SAC' },
      total: '118.00',
      moneda: 'PEN',
      codigoRespuesta: CODIGO_ALTERADO,
      descripcionRespuesta: DESCRIPCION_ALTERADO,
      intentos: 0,
      vencido: false,
    });
  });

  it('la sucursal forzada, el tipo y vencido filtran; los intentos cuentan fe.envio', async () => {
    const soloPrincipal = await enTenant(tenantA.tenantId, () => lectura.listar({ ...SEMANA, estado: 'RECHAZADO', sucursalForzada: tenantA.principal }, { pagina: 1, tamano: 20 }));
    const boletas = await enTenant(tenantA.tenantId, () => lectura.listar({ ...SEMANA, tipo: '03' }, { pagina: 1, tamano: 20 }));
    const vencidos = await enTenant(tenantA.tenantId, () => lectura.listar({ ...SEMANA, vencido: true }, { pagina: 1, tamano: 20 }));

    expect(ids(soloPrincipal.items)).toEqual([tenantA.rechazados[1], tenantA.rechazados[0]]);
    expect(boletas.total).toBe(1);
    expect(vencidos.items).toEqual([expect.objectContaining({ id: tenantA.pendienteVencido, intentos: 2, vencido: true })]);
    expect(await enTenant(tenantA.tenantId, () => lectura.contar({ ...SEMANA, vencido: false }))).toBe(5);
  });

  it('pagina con offset y total sin cambiar', async () => {
    const pagina = await enTenant(tenantA.tenantId, () => lectura.listar(SEMANA, { pagina: 2, tamano: 4 }));

    expect(pagina.total).toBe(6);
    expect(pagina.items).toHaveLength(2);
  });

  it('los totales por estado suman lo mismo que la lista sin estado y respetan la sucursal', async () => {
    const totales = await enTenant(tenantA.tenantId, () => lectura.contarPorEstado(SEMANA));
    const { total } = await enTenant(tenantA.tenantId, () => lectura.listar(SEMANA, { pagina: 1, tamano: 1 }));
    const deNorte = await enTenant(tenantA.tenantId, () => lectura.contarPorEstado({ ...SEMANA, sucursalForzada: tenantA.norte }));

    expect(Object.fromEntries(totales.map(({ estado, cantidad }) => [estado, cantidad]))).toEqual({ RECHAZADO: 3, ACEPTADO: 2, PENDIENTE_ENVIO: 1 });
    expect(totales.reduce((suma, { cantidad }) => suma + cantidad, 0)).toBe(total);
    expect(deNorte).toEqual([{ estado: 'RECHAZADO', cantidad: 1 }]);
  });

  it('el detalle trae los intentos en orden y el calendario; de otra sucursal forzada o de otro tenant, null', async () => {
    const detalle = await enTenant(tenantA.tenantId, () => lectura.detalle(tenantA.pendienteVencido, {}));

    expect(detalle).toMatchObject({ id: tenantA.pendienteVencido, intentos: 2, vencido: true, observaciones: [], xmlArchivoId: null, cdrArchivoId: null });
    expect(detalle?.intentosEnvio.map((intento) => [intento.intento, intento.resultado, intento.duracionMs])).toEqual([
      [1, 'ERROR_TECNICO', 30],
      [2, 'ERROR_TECNICO', 30],
    ]);
    expect(detalle?.proximoIntentoEn).toBeInstanceOf(Date);
    expect(detalle?.venceEnvioEn).toBeInstanceOf(Date);
    expect(await enTenant(tenantA.tenantId, () => lectura.detalle(tenantA.pendienteVencido, { sucursalForzada: tenantA.norte }))).toBeNull();
    expect(await enTenant(tenantB.tenantId, () => lectura.detalle(tenantA.pendienteVencido, {}))).toBeNull();
  });

  it('spec 58b: el detalle trae las líneas por orden y la tasa; el alcance por sucursal sigue igual', async () => {
    const detalle = await enTenant(tenantA.tenantId, () => lectura.detalle(tenantA.aceptada, { sucursalForzada: tenantA.principal }));

    expect(detalle?.tasaIgv).toBe('0.1800');
    expect(detalle?.lineas.map((linea) => [linea.orden, linea.descripcion])).toEqual([
      [1, 'Menú ejecutivo'],
      [2, 'Pisco sour'],
      [3, 'Servicio de catering'],
    ]);
    expect(detalle?.lineas[0]).toEqual({
      orden: 1,
      codigo: null,
      descripcion: 'Menú ejecutivo',
      unidad: 'NIU',
      cantidad: '2.0000',
      valorUnitario: '10.0000',
      afectacionIgv: '10',
      valorVenta: '20.00',
      igv: '3.60',
      precioUnitario: '11.8000',
    });
    expect(await enTenant(tenantA.tenantId, () => lectura.detalle(tenantA.aceptada, { sucursalForzada: tenantA.norte }))).toBeNull();
    expect(await enTenant(tenantB.tenantId, () => lectura.detalle(tenantA.aceptada, {}))).toBeNull();
  });

  it('recorrer entrega todas las filas en el orden de la lista, sin repetir, y solo del tenant', async () => {
    const filtro: FiltroMonitorResuelto = { fechaDesde: '2026-11-01', fechaHasta: '2026-11-30' };
    const recorridas: string[] = [];

    await enTenant(tenantA.tenantId, () => lectura.recorrer(filtro, async (lote) => void recorridas.push(...ids(lote))));
    const { items } = await enTenant(tenantA.tenantId, () => lectura.listar(filtro, { pagina: 1, tamano: TODOS_LOS_LOTES }));

    expect(recorridas).toEqual(ids(items));
    expect(new Set(recorridas).size).toBe(7);
    expect(recorridas).not.toEqual(expect.arrayContaining(tenantB.rechazados));
  });
});
