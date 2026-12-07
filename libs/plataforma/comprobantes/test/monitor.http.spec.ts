import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import request from 'supertest';
import { ConsultarComprobanteMonitor } from '../src/application/monitor/consultar-comprobante-monitor.js';
import { ContarComprobantesPorEstado } from '../src/application/monitor/contar-comprobantes-por-estado.js';
import { ExportarComprobantes } from '../src/application/monitor/exportar-comprobantes.js';
import { ListarComprobantesMonitor } from '../src/application/monitor/listar-comprobantes-monitor.js';
import { ObtenerUrlArchivoCpe } from '../src/application/monitor/obtener-url-archivo-cpe.js';
import { ReenviarComprobante } from '../src/application/monitor/reenviar-comprobante.js';
import { FABRICA_ESCRITOR_MONITOR, type FabricaEscritorMonitor } from '../src/application/ports/escritor-monitor.js';
import { PERMISOS_FE } from '../src/domain/permisos-fe.js';
import { EscritorMonitorXlsx } from '../src/infrastructure/xlsx/escritor-monitor.xlsx.js';
import { MonitorController } from '../src/interface/monitor.controller.js';
import { ArchivosCpeMemoria } from './support/dobles-envio.js';
import { comprobanteMonitor, crearDoblesMonitor, SUCURSAL_NORTE, SUCURSAL_PRINCIPAL, type DoblesMonitor } from './support/dobles-monitor.js';
import { TENANT_A, USUARIO } from './support/dobles.js';

const MFA_MAX_EDAD_SEG = 900;
const RUTA = '/v1/fe/monitor/comprobantes';
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SEMANA = { fecha_desde: '2026-11-24', fecha_hasta: '2026-11-30' };
const RECHAZADO = '0193f3a0-0000-7000-8000-0000000c0001';
const PENDIENTE = '0193f3a0-0000-7000-8000-0000000c0002';
const DEL_NORTE = '0193f3a0-0000-7000-8000-0000000c0003';
const FIRMA_ZIP = 'PK';

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

function cuerpoBinario(respuesta: request.Response, terminar: (error: Error | null, cuerpo: Buffer) => void): void {
  const flujo = respuesta as unknown as NodeJS.ReadableStream;
  const partes: Buffer[] = [];
  flujo.on('data', (parte: Buffer) => partes.push(parte));
  flujo.on('end', () => terminar(null, Buffer.concat(partes)));
}

describe('HTTP /v1/fe/monitor/comprobantes (spec 57)', () => {
  let app: INestApplication;
  let dobles: DoblesMonitor;
  let permisosDelActor: string[];
  let aalDelActor: string;
  let documento: OpenAPIObject;
  const servidor = () => request(app.getHttpServer());

  class PrincipalDePrueba implements CanActivate {
    canActivate(contexto: ExecutionContext): boolean {
      const ahora = Math.floor(Date.now() / 1000);
      contexto.switchToHttp().getRequest().principal = {
        usuarioId: USUARIO,
        tenantId: TENANT_A,
        tipo: 'INTERNO',
        aal: aalDelActor,
        sesionId: 'sesion',
        amr: aalDelActor === 'aal2' ? [{ method: 'totp', timestamp: ahora }] : [],
      };
      return true;
    }
  }

  beforeEach(async () => {
    dobles = crearDoblesMonitor();
    permisosDelActor = [PERMISOS_FE.monitorear, PERMISOS_FE.reenviar, PERMISOS_FE.exportar];
    aalDelActor = 'aal1';
    const rechazo = { estado: 'RECHAZADO' as const, codigoRespuesta: '2335', descripcionRespuesta: 'El documento electrónico ingresado ha sido alterado' };
    dobles.lectura.agregar(comprobanteMonitor({ id: RECHAZADO, numero: 1, fechaEmision: '2026-11-25', xmlArchivoId: 'archivo-xml', ...rechazo }));
    dobles.lectura.agregar(comprobanteMonitor({ id: PENDIENTE, numero: 2, fechaEmision: '2026-11-26', intentos: 3, vencido: true }));
    dobles.lectura.agregar(comprobanteMonitor({ id: DEL_NORTE, numero: 3, fechaEmision: '2026-11-27', sucursalId: SUCURSAL_NORTE }));
    const avisar = () => undefined;
    const modulo = await Test.createTestingModule({
      controllers: [MonitorController],
      providers: [
        { provide: ListarComprobantesMonitor, useValue: new ListarComprobantesMonitor(dobles) },
        { provide: ContarComprobantesPorEstado, useValue: new ContarComprobantesPorEstado(dobles) },
        { provide: ConsultarComprobanteMonitor, useValue: new ConsultarComprobanteMonitor(dobles) },
        { provide: ReenviarComprobante, useValue: new ReenviarComprobante(dobles) },
        { provide: ObtenerUrlArchivoCpe, useValue: new ObtenerUrlArchivoCpe({ ...dobles, archivos: new ArchivosCpeMemoria() }) },
        { provide: ExportarComprobantes, useValue: new ExportarComprobantes({ ...dobles, avisar }) },
        { provide: FABRICA_ESCRITOR_MONITOR, useValue: ((destino) => new EscritorMonitorXlsx(destino)) satisfies FabricaEscritorMonitor },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async (permiso: string) => permiso === PERMISOS_FE.exportar } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    const unidadDeTrabajo: DependenciasGuard[4] = { run: (trabajo) => trabajo() };
    const contexto: DependenciasGuard[5] = { current: () => ({ tenantId: TENANT_A }), run: (_alcance, trabajo) => trabajo() };
    app.useGlobalGuards(
      new PrincipalDePrueba(),
      new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG),
    );
    app.setGlobalPrefix('v1');
    await app.init();
    documento = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  });

  afterEach(() => app?.close());

  it('TR-CA-159: la lista filtra por estado y trae código, descripción, intentos y vencido', async () => {
    const respuesta = await servidor().get(RUTA).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query({ ...SEMANA, estado: 'RECHAZADO' });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({
      total: 1,
      items: [
        expect.objectContaining({
          id: RECHAZADO,
          numero: 'F001-00000001',
          estado: 'RECHAZADO',
          codigo_respuesta: '2335',
          descripcion_respuesta: 'El documento electrónico ingresado ha sido alterado',
          intentos: 0,
          vencido: false,
        }),
      ],
    });
  });

  it('sin fechas o con más de 92 días → 422 RANGO_INVALIDO; un estado, sucursal o página inválidos → 400', async () => {
    const sinFechas = await servidor().get(RUTA).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);
    const largo = await servidor().get(`${RUTA}/totales`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query({ fecha_desde: '2026-08-01', fecha_hasta: '2026-11-30' });

    expect([sinFechas.status, sinFechas.body.codigo]).toEqual([422, 'RANGO_INVALIDO']);
    expect([largo.status, largo.body.codigo]).toEqual([422, 'RANGO_INVALIDO']);
    for (const invalida of [{ estado: 'BORRADOR' }, { sucursal_id: 'no-uuid' }, { tamano: 101 }, { vencido: 'si' }]) {
      const respuesta = await servidor().get(RUTA).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query({ ...SEMANA, ...invalida });
      expect([respuesta.status, respuesta.body.codigo]).toEqual([400, 'SOLICITUD_INVALIDA']);
    }
  });

  it('sin alcance TENANT, pedir la sucursal norte → 403 SUCURSAL_FUERA_DE_ALCANCE; su detalle → 404', async () => {
    const lista = await servidor().get(RUTA).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query({ ...SEMANA, sucursal_id: SUCURSAL_NORTE });
    const detalle = await servidor().get(`${RUTA}/${DEL_NORTE}`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);

    expect([lista.status, lista.body.codigo]).toEqual([403, 'SUCURSAL_FUERA_DE_ALCANCE']);
    expect([detalle.status, detalle.body.codigo]).toEqual([404, 'COMPROBANTE_NO_ENCONTRADO']);
  });

  it('los totales traen los seis estados de la sucursal', async () => {
    const respuesta = await servidor().get(`${RUTA}/totales`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query(SEMANA);

    expect(respuesta.body).toEqual({ PENDIENTE_ENVIO: 1, ENVIADO: 0, ACEPTADO: 0, ACEPTADO_CON_OBSERVACIONES: 0, RECHAZADO: 1, ANULADO: 0 });
  });

  it('el detalle trae intentos, calendario y si hay XML o CDR', async () => {
    const respuesta = await servidor().get(`${RUTA}/${RECHAZADO}`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toMatchObject({ id: RECHAZADO, tiene_xml: true, tiene_cdr: false, intentos_envio: [], proximo_intento_en: null, vence_envio_en: null });
    expect(respuesta.body).toMatchObject({ lineas: [], saldo: '118.00', tasa_igv: '0.1800' });
  });

  it('TR-CA-160: reenviar un RECHAZADO → 422 con el mensaje; un PENDIENTE vencido → 202 y un solo trabajo', async () => {
    const rechazado = await servidor().post(`${RUTA}/${RECHAZADO}/reenvio`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);
    const primero = await servidor().post(`${RUTA}/${PENDIENTE}/reenvio`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);
    const segundo = await servidor().post(`${RUTA}/${PENDIENTE}/reenvio`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);

    expect(rechazado.status).toBe(422);
    expect(rechazado.body).toEqual({ codigo: 'COMPROBANTE_RECHAZADO_NO_REENVIABLE', mensaje: 'Un comprobante rechazado no se reenvía; emita uno nuevo corregido' });
    expect([primero.status, primero.body]).toEqual([202, { comprobante_id: PENDIENTE, intentos: 3 }]);
    expect(segundo.status).toBe(202);
    expect([...dobles.cola.trabajos.keys()]).toEqual([`${PENDIENTE}-m3`]);
  });

  it('sin plat.fe.reenviar → 403 SIN_PERMISO aunque pueda monitorear', async () => {
    permisosDelActor = [PERMISOS_FE.monitorear];

    const respuesta = await servidor().post(`${RUTA}/${PENDIENTE}/reenvio`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);

    expect([respuesta.status, respuesta.body.codigo]).toEqual([403, 'SIN_PERMISO']);
    expect(dobles.cola.trabajos.size).toBe(0);
  });

  it('XML → { url, expira_en }; sin CDR → 404 ARCHIVO_CPE_NO_DISPONIBLE', async () => {
    const xml = await servidor().get(`${RUTA}/${RECHAZADO}/xml`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);
    const cdr = await servidor().get(`${RUTA}/${RECHAZADO}/cdr`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL);

    expect(xml.status).toBe(200);
    expect(Object.keys(xml.body).sort()).toEqual(['expira_en', 'url']);
    expect([cdr.status, cdr.body.codigo]).toEqual([404, 'ARCHIVO_CPE_NO_DISPONIBLE']);
  });

  it('plat.fe.exportar es sensible: con aal1 no exporta; con aal2 sale el XLSX con su nombre y queda auditado', async () => {
    const conAal1 = await servidor().get(`${RUTA}/exportacion`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query(SEMANA);
    expect(conAal1.status).toBe(401);
    expect(dobles.auditoria.entradas).toEqual([]);

    aalDelActor = 'aal2';
    const respuesta = await servidor().get(`${RUTA}/exportacion`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query(SEMANA).buffer(true).parse(cuerpoBinario);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers['content-type']).toBe(TIPO_XLSX);
    expect(respuesta.headers['content-disposition']).toBe('attachment; filename="comprobantes-20261124-20261130.xlsx"');
    expect((respuesta.body as Buffer).subarray(0, 2).toString('latin1')).toBe(FIRMA_ZIP);
    expect(dobles.auditoria.entradas).toEqual([expect.objectContaining({ accion: PERMISOS_FE.exportar, despues: expect.objectContaining({ filas: 2 }) })]);
  });

  it('si la auditoría no responde, la exportación → 503 AUDITORIA_NO_DISPONIBLE en JSON', async () => {
    aalDelActor = 'aal2';
    dobles.auditoria.registrar = () => Promise.reject(new Error('caída'));

    const respuesta = await servidor().get(`${RUTA}/exportacion`).set('X-Sucursal-Id', SUCURSAL_PRINCIPAL).query(SEMANA);

    expect([respuesta.status, respuesta.body.codigo]).toEqual([503, 'AUDITORIA_NO_DISPONIBLE']);
    expect(respuesta.headers['content-disposition']).toBeUndefined();
  });

  it('OpenAPI documenta las siete rutas bajo /v1 con X-Sucursal-Id', () => {
    const rutas = Object.keys(documento.paths).filter((ruta) => ruta.startsWith(RUTA)).sort();

    expect(rutas).toEqual([RUTA, `${RUTA}/exportacion`, `${RUTA}/totales`, `${RUTA}/{id}`, `${RUTA}/{id}/cdr`, `${RUTA}/{id}/reenvio`, `${RUTA}/{id}/xml`]);
    expect(Object.keys(documento.paths[`${RUTA}/{id}/reenvio`].post?.responses ?? {}).sort()).toEqual(['202', '400', '401', '403', '404', '422']);
    expect(Object.keys(documento.paths[`${RUTA}/exportacion`].get?.responses ?? {}).sort()).toEqual(['200', '400', '401', '403', '422', '503']);
    expect(documento.paths[RUTA].get?.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'X-Sucursal-Id', in: 'header', required: true })]));
    const detalle = documento.components?.schemas?.['ComprobanteMonitorDetalleDto'] as { required: string[] };
    expect(detalle.required).toEqual(expect.arrayContaining(['lineas', 'saldo', 'tasa_igv']));
  });
});
