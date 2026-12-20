import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { CLOCK } from '@vitrina/plataforma/kernel-infra';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import { CerrarIncidente } from '../src/application/incidentes/cerrar-incidente.js';
import { ConfirmarIncidente } from '../src/application/incidentes/confirmar-incidente.js';
import { ConsultarIncidente } from '../src/application/incidentes/consultar-incidente.js';
import type { DependenciasIncidentes } from '../src/application/incidentes/dependencias-incidentes.js';
import { DescartarIncidente } from '../src/application/incidentes/descartar-incidente.js';
import { GenerarInformeAnpd } from '../src/application/incidentes/generar-informe-anpd.js';
import { ListarIncidentes } from '../src/application/incidentes/listar-incidentes.js';
import { RegistrarIncidente } from '../src/application/incidentes/registrar-incidente.js';
import { RegistrarMedidas } from '../src/application/incidentes/registrar-medidas.js';
import { RegistrarNotificacionAnpd } from '../src/application/incidentes/registrar-notificacion-anpd.js';
import { Incidente } from '../src/domain/incidente/incidente.js';
import { EscritorInformeAnpdXlsx } from '../src/infrastructure/xlsx/escritor-informe-anpd.xlsx.js';
import { IncidentesController } from '../src/interface/incidentes.controller.js';
import {
  AuditoriaMemoria,
  ContadorMemoria,
  PublicadorMemoria,
  RepositorioIncidentesMemoria,
  TenantsAfectadosMemoria,
  VerificadorMemoria,
} from './support/incidentes-memoria.js';

const OPERADOR = '0193f3a0-0000-7000-8000-000000000001';
const SABORES = '0193f3a0-0000-7000-8000-000000000002';
const ANDINA = '0193f3a0-0000-7000-8000-000000000003';
const SEDE = '0193f3a0-0000-7000-8000-000000000102';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const EVENTO_ROTURA = '0193f3a0-0000-7000-8000-00000000e001';
const GESTIONAR = 'plat.incidente.gestionar';
const MFA_MAX_EDAD_SEG = 900;
const MILISEGUNDOS_POR_SEGUNDO = 1000;
const HORA = 3_600_000;
// TR-CA-223: conocido el 10/10/2026 09:00 de Lima; «ahora» es el 11/10/2026 15:00 de Lima.
const CONOCIDO = '2026-10-10T09:00:00-05:00';
const AHORA = new Date('2026-10-11T20:00:00Z');

class PrincipalDePrueba implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const solicitud = contexto.switchToHttp().getRequest();
    const aal = solicitud.headers['x-prueba-aal'] ?? 'aal2';
    const ahoraSeg = Math.floor(Date.now() / MILISEGUNDOS_POR_SEGUNDO);
    solicitud.principal = { usuarioId: ANA, tenantId: OPERADOR, tipo: 'INTERNO', aal, sesionId: 'sesion', amr: aal === 'aal2' ? [{ method: 'totp', timestamp: ahoraSeg }] : [] };
    return true;
  }
}

type Analizador = Parameters<request.Test['parse']>[0];
const binario = ((respuesta: NodeJS.ReadableStream, alTerminar: (error: Error | null, cuerpo: Buffer) => void): void => {
  const partes: Buffer[] = [];
  respuesta.on('data', (parte: Buffer) => partes.push(parte));
  respuesta.on('end', () => alTerminar(null, Buffer.concat(partes)));
}) as unknown as Analizador;

async function hojas(cuerpo: Buffer): Promise<Record<string, string[][]>> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(cuerpo as unknown as ArrayBuffer);
  return Object.fromEntries(
    libro.worksheets.map((hoja) => {
      const filas: string[][] = [];
      hoja.eachRow((fila) => filas.push((fila.values as unknown[]).slice(1).map((valor) => String(valor ?? ''))));
      return [hoja.name, filas];
    }),
  );
}

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

describe('HTTP /v1/aud/incidentes (spec 63)', () => {
  let app: INestApplication;
  let permisosDelActor: string[];
  let repositorio: RepositorioIncidentesMemoria;
  let auditoria: AuditoriaMemoria;
  let eventos: PublicadorMemoria;
  let verificador: VerificadorMemoria;
  let contador: ContadorMemoria;
  let ahora: Date;
  let siguienteId: number;
  const http = () => request(app.getHttpServer());
  const conSede = (prueba: request.Test) => prueba.set('X-Sucursal-Id', SEDE);
  const registrar = (cuerpo: Record<string, unknown>) =>
    conSede(http().post('/v1/aud/incidentes').send({ fecha_conocimiento: CONOCIDO, descripcion: 'Acceso indebido a la base de clientes', tenants_afectados: [SABORES, ANDINA], ...cuerpo }));
  const accion = (id: string, ruta: string, cuerpo: Record<string, unknown> = {}) => conSede(http().post(`/v1/aud/incidentes/${id}/${ruta}`).send(cuerpo));

  const reloj = { now: () => ahora };
  const ids = { next: () => `0193f3a0-0000-7000-8000-${String(siguienteId++).padStart(12, '0')}` };

  beforeAll(async () => {
    const dependencias = (): DependenciasIncidentes => ({
      unidadDeTrabajo: { run: (trabajo) => trabajo() },
      contexto: { current: () => ({ tenantId: OPERADOR, actorId: ANA }), run: (_alcance, trabajo) => trabajo() },
      reloj,
      ids,
      eventos,
      auditoria,
      verificador,
      repositorio,
    });
    const tenantsAfectados = new TenantsAfectadosMemoria([
      { id: SABORES, nombre: 'Sabores', razonSocial: 'Sabores del Perú S.A.C.', ruc: '20123456789' },
      { id: ANDINA, nombre: 'Andina', razonSocial: null, ruc: null },
    ]);
    // Cada pedido arma el caso de uso con los dobles de la prueba en curso (beforeEach los renueva).
    const conDependencias = (crear: (dependencias: DependenciasIncidentes) => { ejecutar: (...argumentos: never[]) => unknown }) => ({
      ejecutar: (...argumentos: never[]) => crear(dependencias()).ejecutar(...argumentos),
    });
    const modulo = await Test.createTestingModule({
      controllers: [IncidentesController],
      providers: [
        { provide: CLOCK, useValue: reloj },
        { provide: ListarIncidentes, useValue: conDependencias((d) => new ListarIncidentes(d)) },
        { provide: ConsultarIncidente, useValue: conDependencias((d) => new ConsultarIncidente({ ...d, tenantsAfectados })) },
        { provide: RegistrarIncidente, useValue: conDependencias((d) => new RegistrarIncidente({ ...d, contador, tenantsAfectados })) },
        { provide: ConfirmarIncidente, useValue: conDependencias((d) => new ConfirmarIncidente(d)) },
        { provide: DescartarIncidente, useValue: conDependencias((d) => new DescartarIncidente(d)) },
        { provide: RegistrarMedidas, useValue: conDependencias((d) => new RegistrarMedidas(d)) },
        { provide: RegistrarNotificacionAnpd, useValue: conDependencias((d) => new RegistrarNotificacionAnpd(d)) },
        { provide: CerrarIncidente, useValue: conDependencias((d) => new CerrarIncidente(d)) },
        {
          provide: GenerarInformeAnpd,
          useValue: conDependencias((d) => new GenerarInformeAnpd({ ...d, tenantsAfectados, escritor: new EscritorInformeAnpdXlsx(), avisar: () => undefined })),
        },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async (codigo: string) => codigo === GESTIONAR } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    const unidadDeTrabajo: DependenciasGuard[4] = { run: (trabajo) => trabajo() };
    const contexto: DependenciasGuard[5] = { current: () => ({ tenantId: OPERADOR }), run: (_alcance, trabajo) => trabajo() };
    app.useGlobalGuards(new PrincipalDePrueba(), new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG));
    app.setGlobalPrefix('v1');
    await app.init();
  });

  afterAll(() => app?.close());

  beforeEach(() => {
    permisosDelActor = [GESTIONAR];
    repositorio = new RepositorioIncidentesMemoria();
    auditoria = new AuditoriaMemoria();
    eventos = new PublicadorMemoria();
    verificador = new VerificadorMemoria();
    contador = new ContadorMemoria();
    ahora = AHORA;
    siguienteId = 1;
  });

  async function borradorDeIntegridad(): Promise<string> {
    const borrador = Incidente.crearBorradorPorIntegridad({
      id: '0193f3a0-0000-7000-8000-0000000b0001',
      tenantId: OPERADOR,
      codigo: 'INC-2026-0009',
      eventoOrigenId: EVENTO_ROTURA,
      tenantAfectadoId: SABORES,
      descripcion: 'Rotura de la cadena de auditoría',
      ahora: new Date('2026-10-10T08:00:00Z'),
    });
    await repositorio.agregar(borrador);
    return borrador.id;
  }

  it('sin plat.incidente.gestionar, sin aal2 o fuera del tenant operador responde 403/401 y no cambia nada', async () => {
    permisosDelActor = ['plat.auditoria.consultar'];
    expect((await registrar({})).body.codigo).toBe('SIN_PERMISO');

    permisosDelActor = [GESTIONAR];
    const sinMfa = await conSede(http().get('/v1/aud/incidentes').set('x-prueba-aal', 'aal1'));
    expect(sinMfa.status).toBe(401);

    verificador.esOperador = false;
    const respuestas = await Promise.all([registrar({}), conSede(http().get('/v1/aud/incidentes'))]);
    expect(respuestas.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual([
      [403, 'OPERADOR_REQUERIDO'],
      [403, 'OPERADOR_REQUERIDO'],
    ]);
    expect([repositorio.guardados.size, auditoria.entradas, eventos.eventos]).toEqual([0, [], []]);
  });

  it('registra ABIERTO con código INC-AAAA-NNNN correlativo, vence_en a 48 h, evento y auditoría', async () => {
    const primero = await registrar({ categorias_datos: ['IDENTIFICACION'], titulares_estimados: 120 });
    const segundo = await registrar({});

    expect(primero.status).toBe(201);
    expect(primero.body).toMatchObject({
      codigo: 'INC-2026-0001',
      estado: 'ABIERTO',
      origen: 'MANUAL',
      fecha_conocimiento: '2026-10-10T14:00:00.000Z',
      vence_en: '2026-10-12T14:00:00.000Z',
      horas_restantes: 18,
      tenants_afectados: 2,
      tenants_afectados_ids: [SABORES, ANDINA],
      categorias_datos: ['IDENTIFICACION'],
      titulares_estimados: 120,
    });
    expect(segundo.body.codigo).toBe('INC-2026-0002');
    expect(eventos.eventos.map((evento) => evento.eventType)).toEqual(['aud.incidente.registrado', 'aud.incidente.registrado']);
    expect(auditoria.entradas[0]).toMatchObject({
      accion: 'aud.incidente.registrar',
      entidadTipo: 'incidente',
      entidadId: primero.body.id,
      despues: { codigo: 'INC-2026-0001', estado: 'ABIERTO' },
      enmascarar: ['descripcion', 'medidas', 'justificacion_tardia', 'motivo_descarte'],
    });
  });

  it('422 con fecha de conocimiento futura o un tenant afectado inexistente; 400 sin tenants', async () => {
    const futura = await registrar({ fecha_conocimiento: '2026-10-12T09:00:00-05:00' });
    const inexistente = await registrar({ tenants_afectados: [SABORES, '0193f3a0-0000-7000-8000-000000000999'] });
    const sinTenants = await registrar({ tenants_afectados: [] });

    expect([futura.status, futura.body.codigo]).toEqual([422, 'FECHA_CONOCIMIENTO_FUTURA']);
    expect([inexistente.status, inexistente.body.codigo]).toEqual([422, 'TENANT_AFECTADO_INEXISTENTE']);
    expect([sinTenants.status, sinTenants.body.codigo]).toEqual([400, 'SOLICITUD_INVALIDA']);
    expect(repositorio.guardados.size).toBe(0);
  });

  it('TR-CA-223: notificado el 11/10/2026 15:00 queda NOTIFICADO; luego se cierra', async () => {
    const { body } = await registrar({});
    const notificado = await accion(body.id, 'notificacion-anpd', { notificado_en: '2026-10-11T15:00:00-05:00' });
    const cerrado = await accion(body.id, 'cierre');

    expect([notificado.status, notificado.body.estado, notificado.body.notificado_anpd_en]).toEqual([200, 'NOTIFICADO', '2026-10-11T20:00:00.000Z']);
    expect([cerrado.status, cerrado.body.estado]).toEqual([200, 'CERRADO']);
    expect(auditoria.entradas.map((entrada) => entrada.accion)).toEqual(['aud.incidente.registrar', 'aud.incidente.notificar_anpd', 'aud.incidente.cerrar']);
    expect(auditoria.entradas[1]).toMatchObject({ antes: { estado: 'ABIERTO' }, despues: { estado: 'NOTIFICADO' } });
  });

  it('después de vence_en sin justificación responde 422; con ella queda NOTIFICADO_FUERA_DE_PLAZO', async () => {
    const { body } = await registrar({});
    ahora = new Date(new Date(body.vence_en).getTime() + 2 * HORA);
    const tarde = '2026-10-12T10:00:00-05:00';

    const sinJustificacion = await accion(body.id, 'notificacion-anpd', { notificado_en: tarde });
    const conJustificacion = await accion(body.id, 'notificacion-anpd', { notificado_en: tarde, justificacion: 'Se confirmó el alcance el día 3' });

    expect([sinJustificacion.status, sinJustificacion.body.codigo]).toEqual([422, 'JUSTIFICACION_TARDIA_REQUERIDA']);
    expect([conJustificacion.status, conJustificacion.body.estado, conJustificacion.body.justificacion_tardia]).toEqual([
      200,
      'NOTIFICADO_FUERA_DE_PLAZO',
      'Se confirmó el alcance el día 3',
    ]);
  });

  it('una notificación anterior a la fecha de conocimiento responde 422; cerrar un ABIERTO, 409', async () => {
    const { body } = await registrar({});
    const anterior = await accion(body.id, 'notificacion-anpd', { notificado_en: '2026-10-10T08:00:00-05:00' });
    const cierre = await accion(body.id, 'cierre');

    expect([anterior.status, anterior.body.codigo]).toEqual([422, 'NOTIFICACION_ANTERIOR_AL_CONOCIMIENTO']);
    expect([cierre.status, cierre.body.codigo]).toEqual([409, 'TRANSICION_INCIDENTE_INVALIDA']);
  });

  it('un BORRADOR confirmado pasa a ABIERTO con vence_en = conocimiento + 48 h y publica el registro', async () => {
    const id = await borradorDeIntegridad();
    const detalle = await conSede(http().get(`/v1/aud/incidentes/${id}`));
    expect(detalle.body).toMatchObject({ estado: 'BORRADOR', vence_en: null, horas_restantes: null, origen: 'INTEGRIDAD' });

    const confirmado = await accion(id, 'confirmacion', { fecha_conocimiento: CONOCIDO, categorias_datos: ['CONTACTO'] });

    expect(confirmado.body).toMatchObject({ estado: 'ABIERTO', vence_en: '2026-10-12T14:00:00.000Z', categorias_datos: ['CONTACTO'] });
    expect(eventos.eventos.map((evento) => evento.eventType)).toEqual(['aud.incidente.registrado']);
    expect(auditoria.entradas.map((entrada) => entrada.accion)).toEqual(['aud.incidente.confirmar']);
  });

  it('descartar exige motivo (422) y deja DESCARTADO; las medidas de un descartado dan 409', async () => {
    const id = await borradorDeIntegridad();
    const sinMotivo = await accion(id, 'descarte', { motivo: '  ' });
    const descartado = await accion(id, 'descarte', { motivo: 'Filas de prueba sin datos personales' });
    const medidas = await conSede(http().put(`/v1/aud/incidentes/${id}/medidas`).send({ categorias_datos: [], titulares_estimados: null, medidas: 'x' }));

    expect([sinMotivo.status, sinMotivo.body.codigo]).toEqual([422, 'INCIDENTE_INVALIDO']);
    expect([descartado.status, descartado.body.estado, descartado.body.motivo_descarte]).toEqual([200, 'DESCARTADO', 'Filas de prueba sin datos personales']);
    expect(medidas.status).toBe(409);
    expect(eventos.eventos).toEqual([]);
  });

  it('PUT medidas cambia medidas, categorías y titulares y queda auditado con el antes y el después', async () => {
    const { body } = await registrar({});
    const respuesta = await conSede(
      http().put(`/v1/aud/incidentes/${body.id}/medidas`).send({ categorias_datos: ['SALUD'], titulares_estimados: 300, medidas: 'Rotación de credenciales' }),
    );

    expect(respuesta.body).toMatchObject({ categorias_datos: ['SALUD'], titulares_estimados: 300, medidas: 'Rotación de credenciales', version: 2 });
    expect(auditoria.entradas[1]).toMatchObject({
      accion: 'aud.incidente.registrar_medidas',
      antes: { titulares_estimados: null },
      despues: { titulares_estimados: 300, categorias_datos: ['SALUD'] },
    });
  });

  it('lista con filtro de estado y paginación; un id inexistente da 404 y uno mal formado 400', async () => {
    await registrar({});
    await borradorDeIntegridad();

    const abiertos = await conSede(http().get('/v1/aud/incidentes').query({ estado: 'ABIERTO' }));
    const inexistente = await conSede(http().get('/v1/aud/incidentes/0193f3a0-0000-7000-8000-000000000999'));
    const malFormado = await conSede(http().get('/v1/aud/incidentes/no-es-uuid'));

    expect(abiertos.body.total).toBe(1);
    expect(abiertos.body.items[0]).toMatchObject({ codigo: 'INC-2026-0001', horas_restantes: 18 });
    expect(abiertos.body.items[0].descripcion).toBeUndefined();
    expect([inexistente.status, inexistente.body.codigo]).toEqual([404, 'INCIDENTE_NO_ENCONTRADO']);
    expect(malFormado.status).toBe(400);
  });

  it('spec 66: el detalle trae razón social y RUC de cada tenant afectado; las acciones no los traen', async () => {
    const { body } = await registrar({});

    const detalle = await conSede(http().get(`/v1/aud/incidentes/${body.id}`));

    expect(detalle.body.tenants).toEqual([
      { id: SABORES, razon_social: 'Sabores del Perú S.A.C.', ruc: '20123456789' },
      { id: ANDINA, razon_social: null, ruc: null },
    ]);
    expect(body.tenants).toBeUndefined();
  });

  it('spec 66: un tenant afectado que ya no existe en ORG sale con razón social y RUC nulos', async () => {
    const tenantBorrado = '0193f3a0-0000-7000-8000-000000000999';
    const borrador = Incidente.crearBorradorPorIntegridad({
      id: '0193f3a0-0000-7000-8000-0000000b0002',
      tenantId: OPERADOR,
      codigo: 'INC-2026-0010',
      eventoOrigenId: EVENTO_ROTURA,
      tenantAfectadoId: tenantBorrado,
      descripcion: 'Rotura de la cadena de auditoría',
      ahora: new Date('2026-10-10T08:00:00Z'),
    });
    await repositorio.agregar(borrador);

    const detalle = await conSede(http().get(`/v1/aud/incidentes/${borrador.id}`));

    expect([detalle.status, detalle.body.tenants]).toEqual([200, [{ id: tenantBorrado, razon_social: null, ruc: null }]]);
    expect(detalle.body.tenants_afectados_ids).toEqual([tenantBorrado]);
  });

  it('el informe XLSX trae los campos de TR-RF-091 y los tenants con razón social y RUC, y queda auditado', async () => {
    const { body } = await registrar({ categorias_datos: ['IDENTIFICACION', 'CONTACTO'], titulares_estimados: 120, medidas: 'Rotación de credenciales' });
    await accion(body.id, 'notificacion-anpd', { notificado_en: '2026-10-11T15:00:00-05:00' });

    const respuesta = await conSede(http().get(`/v1/aud/incidentes/${body.id}/informe`)).buffer(true).parse(binario);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers['content-disposition']).toBe('attachment; filename="informe-anpd-INC-2026-0001.xlsx"');
    const libro = await hojas(respuesta.body as Buffer);
    expect(Object.fromEntries(libro['Incidente'].slice(1))).toMatchObject({
      'Código': 'INC-2026-0001',
      'Estado': 'NOTIFICADO',
      'Fecha de conocimiento (hora de Perú)': '10/10/2026 09:00:00',
      'Vence el plazo de 48 h (hora de Perú)': '12/10/2026 09:00:00',
      'Notificado a la ANPD (hora de Perú)': '11/10/2026 15:00:00',
      'Descripción': 'Acceso indebido a la base de clientes',
      'Tenants afectados': '2',
      'Categorías de datos': 'IDENTIFICACION, CONTACTO',
      'Titulares estimados': '120',
      'Medidas adoptadas': 'Rotación de credenciales',
    });
    expect(libro['Tenants afectados']).toEqual([
      ['Razón social', 'RUC', 'Cuenta'],
      ['Sabores del Perú S.A.C.', '20123456789', 'Sabores'],
      ['—', '—', 'Andina'],
    ]);
    expect(auditoria.entradas.at(-1)).toMatchObject({ accion: 'aud.incidente.descargar_informe', entidadId: body.id });
  });

  it('si la descarga no se puede auditar responde 503 en JSON y no envía archivo', async () => {
    const { body } = await registrar({});
    auditoria.fallo = new Error('base caída');

    const respuesta = await conSede(http().get(`/v1/aud/incidentes/${body.id}/informe`));

    expect([respuesta.status, respuesta.body.codigo]).toEqual([503, 'AUDITORIA_NO_DISPONIBLE']);
    expect(respuesta.headers['content-disposition']).toBeUndefined();
  });
});
