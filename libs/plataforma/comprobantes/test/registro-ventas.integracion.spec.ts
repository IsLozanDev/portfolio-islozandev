import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AlsTenantContext, InMemoryEventSchemaValidator, KernelInfraModule, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import type { ConsultaRegistroVentas } from '../src/application/ports/lectura-registro-ventas.js';
import { ExportarRegistroVentas } from '../src/application/registro-ventas/exportar-registro-ventas.js';
import type { ComprobanteDelRegistro } from '../src/domain/registro-ventas/fila-registro-ventas.js';
import { validarPeriodo } from '../src/domain/registro-ventas/periodo.js';
import { EscritorRegistroVentasTxt } from '../src/infrastructure/sire/escritor-registro-ventas.txt.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { LecturaMonitorTypeOrm } from '../src/infrastructure/typeorm/lectura-monitor.typeorm.js';
import { LecturaRegistroVentasTypeOrm } from '../src/infrastructure/typeorm/lectura-registro-ventas.typeorm.js';
import { AuditoriaMemoria } from './support/dobles.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const NOVIEMBRE = validarPeriodo('2026-11');
const ESTADOS_DEL_REGISTRO = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'ANULADO'];
/** Más de dos lotes del recorrido (1 000): el keyset tiene que encadenarlos sin repetir ni saltar. */
const BOLETAS_A_ESCALA = 2_345;
const CAMPOS_DEL_ANEXO = 33;

interface DatosEmpresa {
  tenantId: string;
  empresa: string;
  sucursal: string;
  emisor: string;
}

interface FilaInsertada {
  tipo?: string;
  serie?: string;
  numero: number;
  fecha: string;
  estado: string;
  moneda?: string;
  tipoCambio?: string | null;
  origen?: string;
}

describeConDb('Registro de ventas con TypeORM (spec 119, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let lectura: LecturaRegistroVentasTypeOrm;
  let principal: DatosEmpresa;
  let otraEmpresa: DatosEmpresa;
  let deOtroTenant: DatosEmpresa;
  let facturaOrigen: string;
  const sufijo = randomBytes(4).toString('hex');

  const crudo = (consulta: string, parametros: unknown[] = []): Promise<unknown[]> => dataSource.query(consulta, parametros);
  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: uuidV7() }, () => unidadDeTrabajo.run(trabajo));
  const consulta = (empresaId: string, periodo = NOVIEMBRE): ConsultaRegistroVentas => ({ empresaId, periodo });

  async function recorrerTodo(datos: DatosEmpresa, periodo = NOVIEMBRE): Promise<ComprobanteDelRegistro[]> {
    const recorridos: ComprobanteDelRegistro[] = [];
    await enTenant(datos.tenantId, () => lectura.recorrer(consulta(datos.empresa, periodo), async (lote) => void recorridos.push(...lote)));
    return recorridos;
  }

  async function insertar(datos: DatosEmpresa, fila: FilaInsertada): Promise<string> {
    const id = uuidV7();
    const esNota = fila.origen !== undefined;
    await crudo(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, tipo_cambio,
                                   forma_pago, adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv,
                                   total_gravado, total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud,
                                   comprobante_origen_id, tipo_nota, motivo_nota)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'CONTADO', 'RUC', '20512345671', 'CLIENTE SAC', 'GENERAL', 0.18,
               100, 0, 0, 18, 118, $12, gen_random_uuid(), repeat('a', 64), $13, $14, $15)`,
      [
        id,
        datos.tenantId,
        datos.empresa,
        datos.sucursal,
        datos.emisor,
        fila.tipo ?? '01',
        fila.serie ?? 'F001',
        fila.numero,
        fila.fecha,
        fila.moneda ?? 'PEN',
        fila.tipoCambio ?? null,
        fila.estado,
        fila.origen ?? null,
        esNota ? '01' : null,
        esNota ? 'Anulación de la operación' : null,
      ],
    );
    return id;
  }

  async function empresaConEmisor(tenantId: string, ruc: string, codigoSucursal: string): Promise<DatosEmpresa> {
    const [empresa, sucursal, emisor] = [uuidV7(), uuidV7(), uuidV7()];
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, $3, 'FE registro SAC', 1)`, [empresa, tenantId, ruc]);
    await crudo(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, $4, $4, '0000', true, 1)`,
      [sucursal, tenantId, empresa, codigoSucursal],
    );
    await crudo(`INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES ($1, $2, $3, 'SIMULADO', gen_random_uuid(), 'VERIFICADO')`, [
      emisor,
      tenantId,
      empresa,
    ]);
    return { tenantId, empresa, sucursal, emisor };
  }

  async function tenant(codigo: string): Promise<string> {
    const tenantId = uuidV7();
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, 'FE registro', 'ACTIVO', 1)`, [tenantId, codigo]);
    return tenantId;
  }

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();
    const tenantA = await tenant(`registro-a-${sufijo}`);
    principal = await empresaConEmisor(tenantA, '20601234561', 'PRI');
    otraEmpresa = await empresaConEmisor(tenantA, '20601234562', 'OTR');
    deOtroTenant = await empresaConEmisor(await tenant(`registro-b-${sufijo}`), '20601234561', 'PRI');

    facturaOrigen = await insertar(principal, { numero: 1, fecha: '2026-11-03', estado: 'ACEPTADO' });
    await insertar(principal, { numero: 2, fecha: '2026-11-03', estado: 'ACEPTADO_CON_OBSERVACIONES', moneda: 'USD', tipoCambio: '3.75' });
    await insertar(principal, { numero: 3, fecha: '2026-11-04', estado: 'ANULADO', moneda: 'USD' });
    await insertar(principal, { tipo: '07', numero: 1, fecha: '2026-11-20', estado: 'ACEPTADO', origen: facturaOrigen });
    await insertar(principal, { numero: 4, fecha: '2026-11-21', estado: 'RECHAZADO' });
    await insertar(principal, { numero: 5, fecha: '2026-11-22', estado: 'PENDIENTE_ENVIO' });
    await insertar(principal, { numero: 6, fecha: '2026-11-23', estado: 'ENVIADO' });
    await insertar(principal, { numero: 7, fecha: '2026-10-31', estado: 'ACEPTADO' });
    await insertar(principal, { numero: 8, fecha: '2026-12-01', estado: 'ACEPTADO' });
    await insertar(otraEmpresa, { numero: 1, fecha: '2026-11-10', estado: 'ACEPTADO' });
    await insertar(deOtroTenant, { numero: 1, fecha: '2026-11-10', estado: 'ACEPTADO' });

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: new InMemoryEventSchemaValidator() })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    lectura = new LecturaRegistroVentasTypeOrm(unidadDeTrabajo, contexto);
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('cuenta solo la empresa y el periodo pedidos: incluidos sin RECHAZADO y pendientes aparte', async () => {
    const conteo = await enTenant(principal.tenantId, () => lectura.contar(consulta(principal.empresa)));

    expect(conteo).toEqual({ incluidos: 4, pendientes: 2 });
  });

  it('recorre en orden de fecha, tipo, serie y número, con el origen de la nota y el tipo de cambio', async () => {
    const recorridos = await recorrerTodo(principal);

    expect(recorridos.map(({ tipo, serie, numero, fechaEmision, estado }) => [fechaEmision, tipo, serie, numero, estado])).toEqual([
      ['2026-11-03', '01', 'F001', 1, 'ACEPTADO'],
      ['2026-11-03', '01', 'F001', 2, 'ACEPTADO_CON_OBSERVACIONES'],
      ['2026-11-04', '01', 'F001', 3, 'ANULADO'],
      ['2026-11-20', '07', 'F001', 1, 'ACEPTADO'],
    ]);
    expect(recorridos[0]).toMatchObject({
      id: facturaOrigen,
      moneda: 'PEN',
      tipoCambio: null,
      adquirente: { tipoDocumento: 'RUC', numero: '20512345671', nombre: 'CLIENTE SAC' },
      totales: { gravado: '100.00', exonerado: '0.00', inafecto: '0.00', igv: '18.00', total: '118.00' },
      origen: null,
    });
    expect(recorridos[1]).toMatchObject({ moneda: 'USD', tipoCambio: '3.750' });
    expect(recorridos[2]).toMatchObject({ moneda: 'USD', tipoCambio: null });
    expect(recorridos[3].origen).toEqual({ tipo: '01', serie: 'F001', numero: 1, fechaEmision: '2026-11-03' });
  });

  it('aislamiento: otra empresa o el otro tenant no ven las filas; el tenant B no ve la empresa de A', async () => {
    expect((await recorrerTodo(otraEmpresa)).map((comprobante) => comprobante.numero)).toEqual([1]);
    expect(await recorrerTodo(deOtroTenant)).toHaveLength(1);
    expect(await enTenant(deOtroTenant.tenantId, () => lectura.contar(consulta(principal.empresa)))).toEqual({ incluidos: 0, pendientes: 0 });
  });

  it('TR-CA-161 a escala: el TXT tiene tantas líneas como el monitor cuenta para la empresa, el periodo y los estados', async () => {
    await crudo(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
       SELECT gen_random_uuid(), $1, $2, $3, $4, '03', 'B001', numero, DATE '2026-11-01' + (numero % 30), 'PEN', 'CONTADO', 'DOC_0', '-', 'CLIENTES VARIOS',
              'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80, CASE WHEN numero % 50 = 0 THEN 'PENDIENTE_ENVIO' ELSE 'ACEPTADO' END, gen_random_uuid(), repeat('b', 64)
       FROM generate_series(1, $5::integer) AS numero`,
      [principal.tenantId, principal.empresa, principal.sucursal, principal.emisor, BOLETAS_A_ESCALA],
    );
    const monitor = new LecturaMonitorTypeOrm(unidadDeTrabajo, contexto);
    const porEstado = await enTenant(principal.tenantId, () =>
      monitor.contarPorEstado({ fechaDesde: NOVIEMBRE.primerDia, fechaHasta: NOVIEMBRE.ultimoDia, sucursalForzada: principal.sucursal }),
    );
    const delMonitor = porEstado.filter(({ estado }) => ESTADOS_DEL_REGISTRO.includes(estado)).reduce((suma, { cantidad }) => suma + cantidad, 0);

    const recorridos = await recorrerTodo(principal);
    const destino = new PassThrough();
    const partes: Buffer[] = [];
    destino.on('data', (parte: Buffer) => partes.push(parte));
    const exportar = new ExportarRegistroVentas({
      unidadDeTrabajo,
      empresas: { obtener: async () => ({ ruc: '20601234561', razonSocial: 'FE registro SAC' }) as never },
      emisores: { porEmpresa: async () => ({}) as never },
      catalogos: { codigoSunatTipoDocumento: async (codigo) => ({ RUC: '6', DOC_0: '0' })[codigo] ?? null },
      lectura,
      auditoria: new AuditoriaMemoria(),
      avisar: () => undefined,
    });
    await contexto.run({ tenantId: principal.tenantId, actorId: uuidV7() }, () =>
      exportar.ejecutar({ empresaId: principal.empresa, periodo: NOVIEMBRE.texto, formato: 'SIRE_TXT' }, new EscritorRegistroVentasTxt(destino)),
    );
    const lineas = Buffer.concat(partes).toString('utf8').split('\r\n').slice(0, -1);

    expect(delMonitor).toBe(4 + BOLETAS_A_ESCALA - Math.floor(BOLETAS_A_ESCALA / 50));
    expect(new Set(recorridos.map((comprobante) => comprobante.id)).size).toBe(delMonitor);
    expect(lineas).toHaveLength(delMonitor);
    expect(lineas.every((linea) => linea.split('|').length === CAMPOS_DEL_ANEXO)).toBe(true);
    expect(await enTenant(principal.tenantId, () => lectura.contar(consulta(principal.empresa)))).toEqual({
      incluidos: delMonitor,
      pendientes: 2 + Math.floor(BOLETAS_A_ESCALA / 50),
    });
  });
});
