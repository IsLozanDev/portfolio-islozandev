import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Global, Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { AuditoriaPort, EntradaAuditoria } from '@vitrina/plataforma/auditoria';
import type { CatalogoPort, ResultadoValidacion } from '@vitrina/plataforma/catalogos';
import {
  CORRELATIVO_PORT,
  CorrelativosModule,
  ENTIDADES_SEQ,
  SERIES_ACTIVAS_PORT,
  type CorrelativoPort,
  type SeriesActivasPort,
} from '@vitrina/plataforma/correlativos';
import type { EventPublisher } from '@vitrina/plataforma/kernel';
import {
  AlsTenantContext,
  EVENT_PUBLISHER,
  InMemoryEventSchemaValidator,
  KernelInfraModule,
  SystemClock,
  TENANT_CONTEXT,
  TypeOrmUnitOfWork,
  uuidV7,
} from '@vitrina/plataforma/kernel-infra';
import { ConsultarSucursal, ENTIDADES_ORG, LecturaOrganizacionTypeOrm } from '@vitrina/plataforma/org';
import { ALCANCE_ACTOR } from '@vitrina/plataforma/seguridad';
import { DataSource } from 'typeorm';
import { ConsultarComprobante } from '../src/application/consultar-comprobante.js';
import { EmitirComprobante } from '../src/application/emitir-comprobante.js';
import { EmitirNota } from '../src/application/emitir-nota.js';
import type { EmitirComprobanteComando, EmitirNotaComando } from '../src/application/ports/comprobante.port.js';
import {
  ComprobanteNoEncontradoError,
  IdempotenciaConflictoError,
  MontoSuperaSaldoError,
  OrigenNoAceptadoError,
  SerieNotaNoConfiguradaError,
} from '../src/domain/errores.js';
import { EVENTOS_FE } from '../src/domain/eventos-fe.js';
import { CatalogosSunatCatalogo } from '../src/infrastructure/catalogos/catalogos-sunat.catalogo.js';
import { TasaIgvCatalogo } from '../src/infrastructure/catalogos/tasa-igv.catalogo.js';
import { registrarEsquemasFe } from '../src/infrastructure/event-schemas.js';
import { PadronAdquirenteOrg } from '../src/infrastructure/org/padron-adquirente.org.js';
import { SucursalesEmisorasOrg } from '../src/infrastructure/org/sucursales-emisoras.org.js';
import { UmbralBoletaParametros } from '../src/infrastructure/parametros/umbral-boleta.parametros.js';
import { RepositorioBajasTypeOrm } from '../src/infrastructure/typeorm/bajas.repositorio.js';
import { ComprobantesDeEmpresaTypeOrm } from '../src/infrastructure/typeorm/comprobantes-de-empresa.repositorio.js';
import { RepositorioComprobantesTypeOrm } from '../src/infrastructure/typeorm/comprobantes.repositorio.js';
import { RepositorioEmisoresTypeOrm } from '../src/infrastructure/typeorm/emisores.repositorio.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

const RUC_CLIENTE = '20512345671';

interface FilaCruda {
  [columna: string]: unknown;
}

/** CatalogoPort sobre cat.catalogo_item con la vigencia de hoy, sin Redis, en la transacción del caso de uso. */
function catalogoDeLaBase(unidadDeTrabajo: TypeOrmUnitOfWork): CatalogoPort {
  return {
    async validarItem(catalogo: string, codigo: string): Promise<ResultadoValidacion> {
      const [fila] = (await unidadDeTrabajo.manager.query(
        `SELECT i.nombre, i.atributos, i.codigo_externo FROM cat.catalogo_item i JOIN cat.catalogo c ON c.id = i.catalogo_id
          WHERE c.codigo = $1 AND i.codigo = $2 AND i.activo AND i.tenant_id IS NULL
            AND i.vigente_desde <= current_date AND (i.vigente_hasta IS NULL OR i.vigente_hasta >= current_date)`,
        [catalogo, codigo],
      )) as { nombre: string; atributos: Record<string, unknown>; codigo_externo: string | null }[];
      return fila
        ? { valido: true, motivo: null, atributos: fila.atributos, nombre: fila.nombre, codigoExterno: fila.codigo_externo }
        : { valido: false, motivo: 'INEXISTENTE', atributos: null, nombre: null, codigoExterno: null };
    },
  };
}

/** Guarda las entradas en memoria, en la transacción del caso de uso. */
class AuditoriaMemoria implements AuditoriaPort {
  readonly entradas: EntradaAuditoria[] = [];
  registrar(entrada: EntradaAuditoria): Promise<void> {
    this.entradas.push(entrada);
    return Promise.resolve();
  }
}

/** CorrelativosModule pide ALCANCE_ACTOR (de SeguridadModule) para sus casos de uso de series: aquí no se usan. */
@Global()
@Module({ providers: [{ provide: ALCANCE_ACTOR, useValue: {} }], exports: [ALCANCE_ACTOR] })
class AlcanceActorDePrueba {}

describeConDb('Notas de crédito y de débito con TypeORM, SEQ, bloqueo y RLS (spec 54, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let emision: EmitirComprobante;
  let notas: EmitirNota;
  let consulta: ConsultarComprobante;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let comprobantesDeEmpresa: ComprobantesDeEmpresaTypeOrm;
  const auditoria = new AuditoriaMemoria();
  const usuario = uuidV7();
  const tenantA = uuidV7();
  const tenantB = uuidV7();
  const empresaA = uuidV7();
  const empresaB = uuidV7();
  const sucursalA = uuidV7();
  const sucursalSinSeries = uuidV7();
  const sucursalB = uuidV7();
  const sufijo = randomBytes(4).toString('hex');

  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: usuario }, trabajo);
  const crudo = (sql: string, parametros: unknown[] = []): Promise<FilaCruda[]> => dataSource.query(sql, parametros);
  const factura = (cambios: Partial<EmitirComprobanteComando> = {}): EmitirComprobanteComando => ({
    tipo: 'FACTURA',
    empresaId: empresaA,
    sucursalId: sucursalA,
    moneda: 'PEN',
    formaPago: 'CONTADO',
    adquirente: { tipoDocumento: 'RUC', numero: RUC_CLIENTE, nombre: 'CLIENTE SAC' },
    lineas: [
      { descripcion: 'Catering', unidad: 'ZZ', cantidad: '1', valorUnitario: '60', afectacionIgv: '10' },
      { descripcion: 'Bebidas', unidad: 'NIU', cantidad: '4', valorUnitario: '10', afectacionIgv: '10' },
    ],
    claveIdempotencia: uuidV7(),
    ...cambios,
  });
  const notaParcial = (comprobanteOrigenId: string, valorUnitario: string, cambios: Partial<EmitirNotaComando> = {}): EmitirNotaComando => ({
    comprobanteOrigenId,
    tipoNota: '07',
    motivo: 'Devolución por ítem',
    lineas: [{ descripcion: 'Catering', unidad: 'ZZ', cantidad: '1', valorUnitario, afectacionIgv: '10' }],
    claveIdempotencia: uuidV7(),
    ...cambios,
  });
  /** Emite y simula la respuesta de SUNAT: el origen de una nota debe estar aceptado. */
  const aceptada = async (comando: EmitirComprobanteComando = factura()): Promise<string> => {
    const { comprobanteId } = await enTenant(tenantA, () => emision.emitir(comando));
    await crudo(`UPDATE fe.comprobante SET estado = 'ACEPTADO', version = 2, codigo_respuesta = '0', respondido_en = now() WHERE id = $1`, [comprobanteId]);
    return comprobanteId;
  };

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: [...ENTIDADES_FE, ...ENTIDADES_SEQ, ...ENTIDADES_ORG] });
    await dataSource.initialize();
    await crudo(`INSERT INTO seg.usuario (id, email, nombre, tipo, estado) VALUES ($1, $2, 'Caja', 'INTERNO', 'ACTIVO')`, [usuario, `caja-nota-${sufijo}@prueba.pe`]);
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $3, 'FE notas A', 'ACTIVO', 1), ($2, $4, 'FE notas B', 'ACTIVO', 1)`, [
      tenantA,
      tenantB,
      `nota-a-${sufijo}`,
      `nota-b-${sufijo}`,
    ]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20601234561', 'FE A SAC', 1), ($3, $4, '20100070970', 'FE B SAC', 1)`, [
      empresaA,
      tenantA,
      empresaB,
      tenantB,
    ]);
    await crudo(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, 'PRI', 'Principal A', '0000', true, 1), ($4, $2, $3, 'ANX', 'Anexo A', '0001', false, 1),
              ($5, $6, $7, 'PRI', 'Principal B', '0000', true, 1)`,
      [sucursalA, tenantA, empresaA, sucursalSinSeries, sucursalB, tenantB, empresaB],
    );
    await crudo(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
         ($1, $2, $3, 'SIMULADO', $7, 'VERIFICADO'), ($4, $5, $6, 'SIMULADO', $7, 'VERIFICADO')`,
      [uuidV7(), tenantA, empresaA, uuidV7(), tenantB, empresaB, usuario],
    );
    // F001 y B001 de venta; F001 y B001 de NC y FD01 de ND en la principal; la anexa solo vende.
    await crudo(
      `INSERT INTO seq.serie (id, tenant_id, empresa_id, sucursal_id, tipo, serie, digitos, reinicio, ultimo_numero, creado_por, modificado_por)
       SELECT gen_random_uuid(), $1, $2, v.sucursal, v.tipo, v.serie, 8, 'NUNCA', 0, $3, $3
         FROM (VALUES ($4::uuid, 'FACTURA', 'F001'), ($4::uuid, 'BOLETA', 'B001'), ($4::uuid, 'NOTA_CREDITO', 'F001'),
                      ($4::uuid, 'NOTA_CREDITO', 'B001'), ($4::uuid, 'NOTA_DEBITO', 'FD01'), ($5::uuid, 'FACTURA', 'F002')) AS v (sucursal, tipo, serie)`,
      [tenantA, empresaA, usuario, sucursalA, sucursalSinSeries],
    );
    // Lo que el importador carga de docs/datos-oficiales (cat. 03, 02, 07, 09 y 10).
    await crudo(
      `INSERT INTO cat.catalogo_item (id, catalogo_id, codigo, nombre, orden, atributos, vigente_desde)
       SELECT gen_random_uuid(), c.id, v.codigo, v.codigo, v.orden, v.atributos::jsonb, '2026-01-01'
         FROM (VALUES ('UNIDAD_MEDIDA', 'NIU', 1, '{}'), ('UNIDAD_MEDIDA', 'ZZ', 2, '{}'), ('MONEDA', 'PEN', 1, '{}'),
                      ('AFECTACION_IGV', '10', 1, '{"grupo": "GRAVADO", "oneroso": true}'),
                      ('TIPO_NOTA_CREDITO', '01', 1, '{}'), ('TIPO_NOTA_CREDITO', '07', 7, '{}'),
                      ('TIPO_NOTA_DEBITO', '01', 1, '{}')) AS v (catalogo, codigo, orden, atributos)
         JOIN cat.catalogo c ON c.codigo = v.catalogo`,
    );

    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasFe(validador);

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: validador }), AlcanceActorDePrueba, CorrelativosModule.register()] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    comprobantesDeEmpresa = new ComprobantesDeEmpresaTypeOrm(unidadDeTrabajo, contexto);
    const catalogo = catalogoDeLaBase(unidadDeTrabajo);
    const comprobantes = new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto);
    const comunes = {
      unidadDeTrabajo,
      contexto,
      reloj: new SystemClock(),
      ids: { next: uuidV7 },
      publicador: app.get<EventPublisher>(EVENT_PUBLISHER),
      emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
      series: app.get<SeriesActivasPort>(SERIES_ACTIVAS_PORT),
      correlativo: app.get<CorrelativoPort>(CORRELATIVO_PORT),
      catalogos: new CatalogosSunatCatalogo(catalogo),
      comprobantes,
      entorno: { produccionPermitida: false },
    };
    emision = new EmitirComprobante({
      ...comunes,
      sucursales: new SucursalesEmisorasOrg(new ConsultarSucursal({ unidadDeTrabajo, lectura: new LecturaOrganizacionTypeOrm(unidadDeTrabajo, contexto) })),
      tasas: new TasaIgvCatalogo(catalogo, new SystemClock()),
      umbral: new UmbralBoletaParametros({ valor: async <T>() => ({ valor: 700 as T, origen: 'DEFECTO' as const }) }),
      padron: new PadronAdquirenteOrg({ consultar: async () => null }, () => undefined),
    });
    notas = new EmitirNota({ ...comunes, auditoria });
    consulta = new ConsultarComprobante({ unidadDeTrabajo, comprobantes, bajas: new RepositorioBajasTypeOrm(unidadDeTrabajo, contexto) });
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  it('TR-CA-142 de punta a punta: NC 01 sobre la factura aceptada → F001-00000001 por 118,00, saldo 0,00, eventos y auditoría', async () => {
    const origenId = await aceptada();
    const emitida = await enTenant(tenantA, () => notas.emitirNotaCredito({ comprobanteOrigenId: origenId, tipoNota: '01', motivo: 'Anulación de la operación', claveIdempotencia: uuidV7() }));
    expect([emitida.numeroFormateado, emitida.totales.total, emitida.estado]).toEqual(['F001-00000001', '118.00', 'PENDIENTE_ENVIO']);

    const [fila] = await crudo('SELECT tipo, serie, comprobante_origen_id, tipo_nota, motivo_nota, adquirente_numero, modo_envio FROM fe.comprobante WHERE id = $1', [emitida.comprobanteId]);
    expect(fila).toEqual({ tipo: '07', serie: 'F001', comprobante_origen_id: origenId, tipo_nota: '01', motivo_nota: 'Anulación de la operación', adquirente_numero: RUC_CLIENTE, modo_envio: 'INDIVIDUAL' });
    const lineas = await crudo('SELECT orden, valor_venta, igv FROM fe.comprobante_linea WHERE comprobante_id = $1 ORDER BY orden', [emitida.comprobanteId]);
    expect(lineas).toEqual([
      { orden: 1, valor_venta: '60.00', igv: '10.80' },
      { orden: 2, valor_venta: '40.00', igv: '7.20' },
    ]);
    const eventos = await crudo('SELECT event_type, payload FROM sync.outbox WHERE aggregate_id = $1 ORDER BY event_type', [emitida.comprobanteId]);
    expect(eventos.map((evento) => evento.event_type)).toEqual([EVENTOS_FE.comprobanteEmitido, EVENTOS_FE.notaEmitida]);
    expect(eventos[1]?.payload).toMatchObject({ tipo: '07', tipo_nota: '01', comprobante_origen_id: origenId, serie_origen: 'F001', numero_origen: 1 });
    expect(JSON.stringify(eventos)).not.toContain(RUC_CLIENTE);
    expect(auditoria.entradas.at(-1)).toMatchObject({ accion: 'fe.comprobante.nota_credito', entidadId: emitida.comprobanteId, despues: { comprobanteOrigenId: origenId, motivo: 'Anulación de la operación' } });

    const origen = await enTenant(tenantA, () => consulta.ejecutar(origenId));
    const leida = await enTenant(tenantA, () => consulta.ejecutar(emitida.comprobanteId));
    expect([origen.saldo, origen.nota, leida.saldo, leida.nota]).toEqual([
      '0.00',
      null,
      null,
      { tipoNota: '01', motivo: 'Anulación de la operación', comprobanteOrigenId: origenId, numeroOrigen: 'F001-00000001' },
    ]);
  });

  it('dos NC parciales concurrentes sobre el mismo origen no pasan juntas del saldo: la segunda valida con el saldo reducido', async () => {
    const origenId = await aceptada();
    const resultados = await Promise.allSettled([
      enTenant(tenantA, () => notas.ejecutarConReintento('NOTA_CREDITO', notaParcial(origenId, '60'))),
      enTenant(tenantA, () => notas.ejecutarConReintento('NOTA_CREDITO', notaParcial(origenId, '60'))),
    ]);
    expect(resultados.filter((resultado) => resultado.status === 'fulfilled')).toHaveLength(1);
    const [rechazo] = resultados.filter((resultado): resultado is PromiseRejectedResult => resultado.status === 'rejected');
    expect(rechazo?.reason).toBeInstanceOf(MontoSuperaSaldoError);
    expect(String(rechazo?.reason)).toContain('(S/ 47,20)');
    expect((await enTenant(tenantA, () => consulta.ejecutar(origenId))).saldo).toBe('47.20');
  });

  it('la misma Idempotency-Key devuelve la misma nota sin otro número; con otro contenido → 409', async () => {
    const origenId = await aceptada();
    const comando = notaParcial(origenId, '10');
    const primera = await enTenant(tenantA, () => notas.emitirNotaCredito(comando));
    const segunda = await enTenant(tenantA, () => notas.emitirNotaCredito(comando));
    expect([segunda.repetido, segunda.comprobanteId, segunda.numero]).toEqual([true, primera.comprobanteId, primera.numero]);
    await expect(enTenant(tenantA, () => notas.emitirNotaCredito({ ...comando, motivo: 'Otro motivo' }))).rejects.toThrow(IdempotenciaConflictoError);
  });

  it('sin serie de nota en la sucursal del origen → 422 SerieNotaNoConfiguradaError; un origen pendiente → 409', async () => {
    const origenId = await aceptada(factura({ sucursalId: sucursalSinSeries }));
    await expect(enTenant(tenantA, () => notas.emitirNotaCredito(notaParcial(origenId, '10')))).rejects.toThrow(
      'Configure una serie de nota de crédito que empiece con F en la sucursal',
    );
    await expect(enTenant(tenantA, () => notas.emitirNotaCredito(notaParcial(origenId, '10')))).rejects.toThrow(SerieNotaNoConfiguradaError);
    const { comprobanteId } = await enTenant(tenantA, () => emision.emitir(factura()));
    await expect(enTenant(tenantA, () => notas.emitirNotaCredito(notaParcial(comprobanteId, '10')))).rejects.toThrow(OrigenNoAceptadoError);
  });

  it('la nota de una boleta RESUMEN queda PENDIENTE_ENVIO en modo RESUMEN y en la serie B de NC', async () => {
    const boletaId = await aceptada({
      ...factura(),
      tipo: 'BOLETA',
      adquirente: undefined,
      modoEnvio: 'RESUMEN',
      lineas: [{ descripcion: 'Menú', unidad: 'NIU', cantidad: '1', valorUnitario: '40', afectacionIgv: '10' }],
    });
    const emitida = await enTenant(tenantA, () => notas.emitirNotaCredito({ comprobanteOrigenId: boletaId, tipoNota: '01', motivo: 'Anulación', claveIdempotencia: uuidV7() }));
    const [fila] = await crudo('SELECT serie, estado, modo_envio FROM fe.comprobante WHERE id = $1', [emitida.comprobanteId]);
    expect(fila).toEqual({ serie: 'B001', estado: 'PENDIENTE_ENVIO', modo_envio: 'RESUMEN' });
  });

  it('TR-CA-144: ND 01 por intereses de 25,00 → FD01 con IGV 4,50, total 29,50 y el saldo del origen sube', async () => {
    const origenId = await aceptada();
    const emitida = await enTenant(tenantA, () =>
      notas.emitirNotaDebito({
        comprobanteOrigenId: origenId,
        tipoNota: '01',
        motivo: 'Intereses por mora',
        lineas: [{ descripcion: 'Intereses', unidad: 'ZZ', cantidad: '1', valorUnitario: '25', afectacionIgv: '10' }],
        claveIdempotencia: uuidV7(),
      }),
    );
    expect([emitida.serie, emitida.totales.igv, emitida.totales.total]).toEqual(['FD01', '4.50', '29.50']);
    expect((await enTenant(tenantA, () => consulta.ejecutar(origenId))).saldo).toBe('147.50');
    expect(auditoria.entradas.at(-1)?.accion).toBe('fe.comprobante.nota_debito');
  });

  it('TR-RN-022: el origen, el tipo y el motivo de una nota no cambian en la base', async () => {
    const origenId = await aceptada();
    const { comprobanteId } = await enTenant(tenantA, () => notas.emitirNotaCredito(notaParcial(origenId, '5')));
    await expect(crudo(`UPDATE fe.comprobante SET motivo_nota = 'Cambiado' WHERE id = $1`, [comprobanteId])).rejects.toMatchObject({ driverError: { code: '23001' } });
  });

  it('SP-20: la empresa con comprobantes los tiene para su tenant; otra empresa u otro tenant, no', async () => {
    await aceptada();
    const tieneAlguno = (tenantId: string, empresaId: string) => enTenant(tenantId, () => unidadDeTrabajo.run(() => comprobantesDeEmpresa.tieneAlguno(empresaId)));
    expect(await tieneAlguno(tenantA, empresaA)).toBe(true);
    expect(await tieneAlguno(tenantA, uuidV7())).toBe(false);
    expect(await tieneAlguno(tenantB, empresaB)).toBe(false);
    expect(await tieneAlguno(tenantB, empresaA)).toBe(false);
  });

  it('TR-RNF-010: el tenant B no emite una nota sobre el comprobante de A ni ve su saldo', async () => {
    const origenId = await aceptada();
    await expect(enTenant(tenantB, () => notas.emitirNotaCredito(notaParcial(origenId, '10')))).rejects.toThrow(ComprobanteNoEncontradoError);
    await expect(enTenant(tenantB, () => consulta.ejecutar(origenId))).rejects.toThrow(ComprobanteNoEncontradoError);
    expect(await crudo('SELECT 1 FROM fe.comprobante WHERE comprobante_origen_id = $1', [origenId])).toEqual([]);
  });
});
