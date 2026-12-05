import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Module, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Clock, EventPublisher } from '@vitrina/plataforma/kernel';
import { AlsTenantContext, EVENT_PUBLISHER, InMemoryEventSchemaValidator, KernelInfraModule, TENANT_CONTEXT, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { DataSource } from 'typeorm';
import { BarrerResumenes } from '../src/application/barrer-resumenes.js';
import { ConsultarTicket } from '../src/application/consultar-ticket.js';
import { EnviarDocumentoAsincrono } from '../src/application/enviar-documento-asincrono.js';
import { GenerarResumenesDebidos } from '../src/application/generar-resumenes-debidos.js';
import type { TrabajoResumenFe } from '../src/application/ports/cola-resumenes-fe.js';
import type { EmpresaEmisora } from '../src/application/ports/empresa-emisora.port.js';
import type { ProveedorFe } from '../src/application/ports/proveedores-fe.js';
import { SolicitarBaja } from '../src/application/solicitar-baja.js';
import { EVENTOS_FE } from '../src/domain/eventos-fe.js';
import { registrarEsquemasFe } from '../src/infrastructure/event-schemas.js';
import { ResolutorPseMapa } from '../src/infrastructure/pse/resolutor-pse.js';
import { PseSimulador, TOKEN_SIMULAR_EN_PROCESO, TOKEN_SIMULAR_ERROR, TOKEN_SIMULAR_RECHAZO } from '../src/infrastructure/pse/simulador/pse.simulador.js';
import { RepositorioBajasTypeOrm } from '../src/infrastructure/typeorm/bajas.repositorio.js';
import { RepositorioComprobantesTypeOrm } from '../src/infrastructure/typeorm/comprobantes.repositorio.js';
import { EmisoresConResumenPendienteSql } from '../src/infrastructure/typeorm/emisores-con-resumen-pendiente.sql.js';
import { RepositorioEmisoresTypeOrm } from '../src/infrastructure/typeorm/emisores.repositorio.js';
import { ENTIDADES_FE } from '../src/infrastructure/typeorm/entidades.js';
import { RepositorioResumenesTypeOrm } from '../src/infrastructure/typeorm/resumenes.repositorio.js';
import { createTempDb, describeConDb, type TempDb } from './support/temp-db.js';

/** 15:00 de Lima: la hora del resumen de 14:00 ya pasó; la de 16:00, no. */
const AHORA = new Date('2026-12-05T20:00:00.000Z');
const AYER = '2026-12-04';
const HORA_PASADA = '14:00';
const HORA_POR_LLEGAR = '16:00';
const TOKEN_ACEPTA = 'token-del-simulador';
const BOLETAS_DEL_DIA = 320;
const RUC_EMISOR = '20601234561';
const URL_SIMULADOR = 'https://simulador.invalid/api/v1/ruta';

const SIMULADO: ProveedorFe = {
  codigo: 'SIMULADO',
  requiereCertificado: false,
  seriePrueba: null,
  dominiosPermitidos: ['simulador.invalid'],
  urlBeta: null,
  urlProduccion: null,
  urlConsultaProduccion: null,
};

interface FilaCruda {
  [columna: string]: unknown;
}

interface EmisorSembrado {
  tenantId: string;
  empresaId: string;
  sucursalId: string;
  emisorId: string;
}

interface Emision {
  tipo: '01' | '03';
  serie: string;
  desde: number;
  cantidad: number;
  estado: 'PENDIENTE_ENVIO' | 'ACEPTADO';
  modo: 'INDIVIDUAL' | 'RESUMEN';
}

describeConDb('Resumen diario y comunicación de baja con TypeORM y el simulador (spec 55, PostgreSQL 16)', () => {
  let baseTemporal: TempDb;
  let dataSource: DataSource;
  let app: INestApplicationContext;
  let contexto: AlsTenantContext;
  let unidadDeTrabajo: TypeOrmUnitOfWork;
  let barrido: BarrerResumenes;
  let enviar: EnviarDocumentoAsincrono;
  let consultar: ConsultarTicket;
  let baja: SolicitarBaja;
  let token = TOKEN_ACEPTA;
  let horaResumen = HORA_PASADA;
  const consultasEncoladas: TrabajoResumenFe[] = [];
  const sufijo = randomBytes(4).toString('hex');
  const reloj: Clock = { now: () => AHORA };

  const crudo = (consulta: string, parametros: unknown[] = []): Promise<FilaCruda[]> => dataSource.query(consulta, parametros);
  const enTenant = <Resultado>(tenantId: string, trabajo: () => Promise<Resultado>): Promise<Resultado> =>
    contexto.run({ tenantId, actorId: uuidV7() }, trabajo);
  const resumenesDe = (emisorId: string) =>
    crudo('SELECT id, identificador, estado, codigo_respuesta, ticket FROM fe.resumen_diario WHERE emisor_id = $1 ORDER BY correlativo', [emisorId]);
  const itemsDe = (resumenId: unknown) => crudo('SELECT comprobante_id, accion FROM fe.resumen_item WHERE resumen_id = $1', [resumenId]);
  const estadosDe = async (ids: string[]) =>
    new Set((await crudo('SELECT estado FROM fe.comprobante WHERE id = ANY($1::uuid[])', [ids])).map((fila) => fila.estado));
  const eventosDe = async (eventType: string, ids: unknown[]) =>
    Number((await crudo('SELECT count(*) AS total FROM sync.outbox WHERE event_type = $1 AND aggregate_id = ANY($2::uuid[])', [eventType, ids]))[0].total);

  async function sembrarEmisor(): Promise<EmisorSembrado> {
    const sembrado = { tenantId: uuidV7(), empresaId: uuidV7(), sucursalId: uuidV7(), emisorId: uuidV7() };
    const codigo = `rc-${sufijo}-${sembrado.tenantId.slice(-6)}`;
    await crudo(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, 'FE resumen', 'ACTIVO', 1)`, [sembrado.tenantId, codigo]);
    await crudo(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, $3, 'FE resumen SAC', 1)`, [
      sembrado.empresaId,
      sembrado.tenantId,
      RUC_EMISOR,
    ]);
    await crudo(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, 'PRI', 'Principal', '0000', true, 1)`,
      [sembrado.sucursalId, sembrado.tenantId, sembrado.empresaId],
    );
    await crudo(
      `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado, secreto_credencial_id, url_proveedor)
       VALUES ($1, $2, $3, 'SIMULADO', gen_random_uuid(), 'VERIFICADO', gen_random_uuid(), $4)`,
      [sembrado.emisorId, sembrado.tenantId, sembrado.empresaId, URL_SIMULADOR],
    );
    return sembrado;
  }

  /** Comprobantes de ayer con una línea cada uno, sin pasar por la emisión (ya probada en el spec 51). */
  async function emitir(emisor: EmisorSembrado, { tipo, serie, desde, cantidad, estado, modo }: Emision): Promise<string[]> {
    const factura = tipo === '01';
    const filas = await crudo(
      `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                   adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                   total_exonerado, total_inafecto, igv, total, estado, modo_envio, clave_idempotencia, huella_solicitud,
                                   codigo_respuesta, respondido_en)
       SELECT gen_random_uuid(), $1, $2, $3, $4, $5, $6, n, $7, 'PEN', 'CONTADO', $8, $9, $10, 'GENERAL', 0.18, 10, 0, 0, 1.80, 11.80,
              $11::varchar, $12, gen_random_uuid(), repeat('a', 64), CASE WHEN $11::varchar = 'ACEPTADO' THEN '0' END, CASE WHEN $11::varchar = 'ACEPTADO' THEN now() END
         FROM generate_series($13::int, $14::int) AS n
       RETURNING id`,
      [
        emisor.tenantId,
        emisor.empresaId,
        emisor.sucursalId,
        emisor.emisorId,
        tipo,
        serie,
        AYER,
        factura ? 'RUC' : 'DOC_0',
        factura ? '20512345671' : '0',
        factura ? 'CLIENTE SAC' : 'CLIENTES VARIOS',
        estado,
        modo,
        desde,
        desde + cantidad - 1,
      ],
    );
    const ids = filas.map((fila) => String(fila.id));
    await crudo(
      `INSERT INTO fe.comprobante_linea (comprobante_id, tenant_id, orden, descripcion, unidad, cantidad, valor_unitario, afectacion_igv, valor_venta, igv, precio_unitario)
       SELECT id, $2, 1, 'Menú', 'NIU', 1, 10, '10', 10, 1.80, 11.80 FROM unnest($1::uuid[]) AS id`,
      [ids, emisor.tenantId],
    );
    return ids;
  }

  const boletas = (emisor: EmisorSembrado, cantidad: number, desde = 1) =>
    emitir(emisor, { tipo: '03', serie: 'B001', desde, cantidad, estado: 'PENDIENTE_ENVIO', modo: 'RESUMEN' });

  beforeAll(async () => {
    baseTemporal = await createTempDb();
    dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_FE });
    await dataSource.initialize();
    const validador = new InMemoryEventSchemaValidator();
    registrarEsquemasFe(validador);

    @Module({ imports: [KernelInfraModule.register({ dataSource, validator: validador })] })
    class PruebaModule {}

    app = await NestFactory.createApplicationContext(PruebaModule, { logger: false });
    contexto = app.get(TENANT_CONTEXT);
    unidadDeTrabajo = app.get(TypeOrmUnitOfWork);
    const publicador = app.get<EventPublisher>(EVENT_PUBLISHER);
    const comprobantes = new RepositorioComprobantesTypeOrm(unidadDeTrabajo, contexto);
    const resumenes = new RepositorioResumenesTypeOrm(unidadDeTrabajo, contexto);
    const bajas = new RepositorioBajasTypeOrm(unidadDeTrabajo, contexto);
    const empresa = (id: string): Promise<EmpresaEmisora> =>
      Promise.resolve({ id, ruc: RUC_EMISOR, activa: true, razonSocial: 'FE resumen SAC', nombreComercial: null, domicilioFiscal: 'AV. LARCO 123', ubigeo: '150122', logoArchivoId: null, telefono: null, correo: null, sitioWeb: null });
    const dependencias = {
      unidadDeTrabajo,
      contexto,
      reloj,
      ids: { next: uuidV7 },
      publicador,
      comprobantes,
      resumenes,
      bajas,
      emisores: new RepositorioEmisoresTypeOrm(unidadDeTrabajo, contexto),
      empresas: { obtener: empresa, listarActivas: () => Promise.resolve([]) },
      sucursales: { codigoEstablecimiento: () => Promise.resolve('0000') },
      catalogos: { codigoSunatTipoDocumento: (codigo: string) => Promise.resolve(codigo === 'RUC' ? '6' : '0') },
      proveedores: { obtener: () => Promise.resolve(SIMULADO) },
      boveda: { leer: () => Promise.resolve(new TextEncoder().encode(token)) },
      resolutor: new ResolutorPseMapa({ SIMULADO: new PseSimulador() }),
      archivos: {
        guardarXml: () => Promise.resolve(uuidV7()),
        guardarXmlAsincrono: () => Promise.resolve(uuidV7()),
        guardarCdrAsincrono: () => Promise.resolve(uuidV7()),
      },
      cola: { encolarConsulta: async (trabajo: TrabajoResumenFe) => void consultasEncoladas.push(trabajo) },
      horaResumen: { de: () => Promise.resolve(horaResumen) },
      informar: () => undefined,
      avisar: () => undefined,
    };
    enviar = new EnviarDocumentoAsincrono(dependencias);
    consultar = new ConsultarTicket(dependencias);
    barrido = new BarrerResumenes({
      ...dependencias,
      emisores: new EmisoresConResumenPendienteSql(dataSource),
      generar: new GenerarResumenesDebidos(dependencias),
      enviar,
      consultar,
    });
    baja = new SolicitarBaja({
      ...dependencias,
      auditoria: { registrar: () => Promise.resolve(), registrarAccesoSensible: () => Promise.resolve() },
      plazo: { dias: () => Promise.resolve(7) },
    });
  });

  afterAll(async () => {
    await app?.close();
    await dataSource?.destroy();
    await baseTemporal?.drop();
  });

  beforeEach(() => {
    token = TOKEN_ACEPTA;
    horaResumen = HORA_PASADA;
  });

  it('sin candidatos no se crea ni se envía ningún resumen', async () => {
    const emisor = await sembrarEmisor();
    await emitir(emisor, { tipo: '01', serie: 'F001', desde: 1, cantidad: 1, estado: 'PENDIENTE_ENVIO', modo: 'INDIVIDUAL' });

    await barrido.ejecutar();

    expect(await resumenesDe(emisor.emisorId)).toEqual([]);
  });

  it('antes de la hora de plat.fe.resumen_hora no se genera el resumen del día', async () => {
    const emisor = await sembrarEmisor();
    await boletas(emisor, 2);
    horaResumen = HORA_POR_LLEGAR;

    await barrido.ejecutar();

    expect(await resumenesDe(emisor.emisorId)).toEqual([]);
    horaResumen = HORA_PASADA;
    await barrido.ejecutar();
    expect(await resumenesDe(emisor.emisorId)).toHaveLength(1);
    await barrido.ejecutar();
  });

  it('TR-CA-146: 320 boletas de ayer → un resumen ACEPTADO y las 320 ACEPTADO con su cpe.aceptado; dos barridos no repiten el resumen', async () => {
    const emisor = await sembrarEmisor();
    const ids = await boletas(emisor, BOLETAS_DEL_DIA);

    await barrido.ejecutar();
    await enTenant(emisor.tenantId, () => new GenerarResumenesDebidos({ ...barridoDependencias(), contexto }).generar(emisor));

    const [enviado, ...otros] = await resumenesDe(emisor.emisorId);
    expect(otros).toEqual([]);
    expect(enviado).toMatchObject({ estado: 'ENVIADO', identificador: 'RC-20261205-1' });
    expect(await itemsDe(enviado.id)).toHaveLength(BOLETAS_DEL_DIA);
    expect(consultasEncoladas.at(-1)).toEqual({ tenantId: emisor.tenantId, clase: 'RESUMEN', documentoId: enviado.id });

    await barrido.ejecutar();

    expect((await resumenesDe(emisor.emisorId))[0]).toMatchObject({ estado: 'ACEPTADO', codigo_respuesta: '0' });
    expect(await estadosDe(ids)).toEqual(new Set(['ACEPTADO']));
    expect(await eventosDe(EVENTOS_FE.comprobanteAceptado, ids)).toBe(BOLETAS_DEL_DIA);
    const sinFirma = await crudo('SELECT count(*) AS total FROM fe.comprobante WHERE id = ANY($1::uuid[]) AND (hash IS NULL OR cdr_archivo_id IS NULL)', [ids]);
    expect(Number(sinFirma[0].total)).toBe(0);
  });

  it('TR-CA-147: resumen rechazado → RECHAZADO con el código, boletas en PENDIENTE_ENVIO que no entran solas a otro resumen y fe.resumen.rechazado', async () => {
    const emisor = await sembrarEmisor();
    const ids = await boletas(emisor, 3);
    token = TOKEN_SIMULAR_RECHAZO;

    await barrido.ejecutar();
    await barrido.ejecutar();
    await barrido.ejecutar();

    const resumenes = await resumenesDe(emisor.emisorId);
    expect(resumenes).toEqual([expect.objectContaining({ estado: 'RECHAZADO', codigo_respuesta: '2072' })]);
    expect(await estadosDe(ids)).toEqual(new Set(['PENDIENTE_ENVIO']));
    expect(await eventosDe(EVENTOS_FE.resumenRechazado, [resumenes[0].id])).toBe(1);
  });

  it('un ticket EN_PROCESO se vuelve a consultar en el barrido siguiente', async () => {
    const emisor = await sembrarEmisor();
    const ids = await boletas(emisor, 2);
    token = TOKEN_SIMULAR_EN_PROCESO;

    await barrido.ejecutar();
    await barrido.ejecutar();
    expect((await resumenesDe(emisor.emisorId))[0]).toMatchObject({ estado: 'ENVIADO' });

    token = TOKEN_ACEPTA;
    await barrido.ejecutar();
    expect((await resumenesDe(emisor.emisorId))[0]).toMatchObject({ estado: 'ACEPTADO' });
    expect(await estadosDe(ids)).toEqual(new Set(['ACEPTADO']));
  });

  it('un ERROR_TECNICO al enviar deja el resumen PENDIENTE y el barrido siguiente reenvía el mismo identificador', async () => {
    const emisor = await sembrarEmisor();
    await boletas(emisor, 2);
    token = TOKEN_SIMULAR_ERROR;

    await barrido.ejecutar();
    const [pendiente] = await resumenesDe(emisor.emisorId);
    expect(pendiente).toMatchObject({ estado: 'PENDIENTE', ticket: null });

    token = TOKEN_ACEPTA;
    await barrido.ejecutar();
    const resumenes = await resumenesDe(emisor.emisorId);
    expect(resumenes).toEqual([expect.objectContaining({ id: pendiente.id, identificador: pendiente.identificador, estado: 'ENVIADO' })]);
    await barrido.ejecutar();
  });

  it('TR-CA-148: baja de F001-00000102 aceptada ayer → RA enviada y, al aceptarse, ANULADO con cpe.anulado', async () => {
    const emisor = await sembrarEmisor();
    const [facturaId] = await emitir(emisor, { tipo: '01', serie: 'F001', desde: 102, cantidad: 1, estado: 'ACEPTADO', modo: 'INDIVIDUAL' });

    const solicitada = await enTenant(emisor.tenantId, () => baja.ejecutar({ comprobanteId: facturaId, motivo: 'RUC del adquirente errado' }));
    expect(solicitada).toMatchObject({ via: 'BAJA', estado: 'SOLICITADA' });
    const trabajo: TrabajoResumenFe = { tenantId: emisor.tenantId, clase: 'BAJA', documentoId: String(solicitada.comunicacionBajaId) };

    await enviar.ejecutar(trabajo);
    const [enviada] = await crudo('SELECT identificador, estado FROM fe.comunicacion_baja WHERE id = $1', [trabajo.documentoId]);
    expect(enviada).toEqual({ identificador: 'RA-20261205-1', estado: 'ENVIADO' });

    await consultar.ejecutar(trabajo);
    expect((await crudo('SELECT estado FROM fe.comunicacion_baja WHERE id = $1', [trabajo.documentoId]))[0].estado).toBe('ACEPTADO');
    expect(await estadosDe([facturaId])).toEqual(new Set(['ANULADO']));
    expect(await eventosDe(EVENTOS_FE.comprobanteAnulado, [facturaId])).toBe(1);
  });

  it('la baja de una boleta aceptada entra al siguiente resumen con ANULAR y la boleta queda ANULADO al aceptarse', async () => {
    const emisor = await sembrarEmisor();
    const [boletaId] = await emitir(emisor, { tipo: '03', serie: 'B001', desde: 50, cantidad: 1, estado: 'ACEPTADO', modo: 'RESUMEN' });

    const solicitada = await enTenant(emisor.tenantId, () => baja.ejecutar({ comprobanteId: boletaId, motivo: 'Venta anulada en caja' }));
    expect(solicitada).toMatchObject({ via: 'RESUMEN', comunicacionBajaId: null });

    await barrido.ejecutar();
    const [resumen] = await resumenesDe(emisor.emisorId);
    expect(await itemsDe(resumen.id)).toEqual([{ comprobante_id: boletaId, accion: 'ANULAR' }]);

    await barrido.ejecutar();
    expect(await estadosDe([boletaId])).toEqual(new Set(['ANULADO']));
    expect((await crudo('SELECT estado FROM fe.solicitud_baja WHERE comprobante_id = $1', [boletaId]))[0].estado).toBe('ACEPTADA');
  });

  it('aislamiento: cada tenant tiene su resumen y no lee el del otro', async () => {
    const emisorA = await sembrarEmisor();
    const emisorB = await sembrarEmisor();
    const idsA = await boletas(emisorA, 2);
    const idsB = await boletas(emisorB, 1);

    await barrido.ejecutar();

    const [resumenA] = await resumenesDe(emisorA.emisorId);
    const [resumenB] = await resumenesDe(emisorB.emisorId);
    expect((await itemsDe(resumenA.id)).map((item) => item.comprobante_id).sort()).toEqual([...idsA].sort());
    expect((await itemsDe(resumenB.id)).map((item) => item.comprobante_id)).toEqual(idsB);
    const repositorio = new RepositorioResumenesTypeOrm(unidadDeTrabajo, contexto);
    expect(await enTenant(emisorA.tenantId, () => unidadDeTrabajo.run(() => repositorio.porId(String(resumenB.id))))).toBeNull();
    await barrido.ejecutar();
  });

  function barridoDependencias() {
    return {
      unidadDeTrabajo,
      reloj,
      ids: { next: uuidV7 },
      horaResumen: { de: () => Promise.resolve(horaResumen) },
      resumenes: new RepositorioResumenesTypeOrm(unidadDeTrabajo, contexto),
      bajas: new RepositorioBajasTypeOrm(unidadDeTrabajo, contexto),
    };
  }
});
