import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CLOCK } from '@vitrina/plataforma/kernel-infra';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import { ConsultarSolicitudArco } from '../src/application/arco/consultar-solicitud-arco.js';
import type { DependenciasArco } from '../src/application/arco/dependencias-arco.js';
import { ListarSolicitudesArco } from '../src/application/arco/listar-solicitudes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import { ArcoController } from '../src/interface/arco.controller.js';
import { CalendarioMemoria, DocumentosMemoria, PlazosMemoria, RepositorioSolicitudesArcoMemoria, TitularesMemoria } from './support/arco-memoria.js';
import { AuditoriaMemoria, ContadorMemoria, PublicadorMemoria } from './support/incidentes-memoria.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const SEDE = '0193f3a0-0000-7000-8000-000000000102';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a001';
const ARCHIVO = '0193f3a0-0000-7000-8000-00000000f001';
const REGISTRAR = 'plat.arco.registrar';
const ATENDER = 'plat.arco.atender';
const MFA_MAX_EDAD_SEG = 900;
const MILISEGUNDOS_POR_SEGUNDO = 1000;
// Lunes 12/10/2026 a las 10:00 de Lima.
const AHORA = new Date('2026-10-12T15:00:00Z');

class PrincipalDePrueba implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const solicitud = contexto.switchToHttp().getRequest();
    const aal = solicitud.headers['x-prueba-aal'] ?? 'aal2';
    const ahoraSeg = Math.floor(Date.now() / MILISEGUNDOS_POR_SEGUNDO);
    solicitud.principal = { usuarioId: ANA, tenantId: TENANT, tipo: 'INTERNO', aal, sesionId: 'sesion', amr: aal === 'aal2' ? [{ method: 'totp', timestamp: ahoraSeg }] : [] };
    return true;
  }
}

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

describe('HTTP /v1/aud/arco (spec 64)', () => {
  let app: INestApplication;
  let permisosDelActor: string[];
  let repositorio: RepositorioSolicitudesArcoMemoria;
  let auditoria: AuditoriaMemoria;
  let eventos: PublicadorMemoria;
  let documentos: DocumentosMemoria;
  let contador: ContadorMemoria;
  const calendario = new CalendarioMemoria();
  const reloj = { now: () => AHORA };
  const http = () => request(app.getHttpServer());
  const conSede = (prueba: request.Test) => prueba.set('X-Sucursal-Id', SEDE);
  const cuerpo = (cambios: Record<string, unknown> = {}) => ({
    id: SOLICITUD,
    derecho: 'ACCESO',
    descripcion: 'Quiero saber qué datos míos guardan',
    canal: 'CORREO',
    recibida_en: '2026-10-12',
    titular: { tipo_documento: 'DNI', numero_documento: '45678912', nombre: 'Juana Quispe', correo: 'juana@correo.pe' },
    documento_archivo_id: ARCHIVO,
    ...cambios,
  });
  const registrar = (cambios: Record<string, unknown> = {}) => conSede(http().post('/v1/aud/arco').send(cuerpo(cambios)));

  beforeAll(async () => {
    const dependencias = (): DependenciasArco => ({
      unidadDeTrabajo: { run: (trabajo) => trabajo() },
      contexto: { current: () => ({ tenantId: TENANT, actorId: ANA }), run: (_alcance, trabajo) => trabajo() },
      reloj,
      eventos,
      auditoria,
      repositorio,
    });
    // Cada pedido arma el caso de uso con los dobles de la prueba en curso (beforeEach los renueva).
    const conDependencias = (crear: (dependencias: DependenciasArco) => { ejecutar: (...argumentos: never[]) => unknown }) => ({
      ejecutar: (...argumentos: never[]) => crear(dependencias()).ejecutar(...argumentos),
    });
    const modulo = await Test.createTestingModule({
      controllers: [ArcoController],
      providers: [
        { provide: CLOCK, useValue: reloj },
        {
          provide: RegistrarSolicitudArco,
          useValue: conDependencias(
            (d) => new RegistrarSolicitudArco({ ...d, contador, documentos, titulares: new TitularesMemoria(), plazos: new PlazosMemoria(), calendario }),
          ),
        },
        { provide: ListarSolicitudesArco, useValue: conDependencias((d) => new ListarSolicitudesArco({ ...d, calendario })) },
        { provide: ConsultarSolicitudArco, useValue: conDependencias((d) => new ConsultarSolicitudArco({ ...d, calendario })) },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async (codigo: string) => codigo === REGISTRAR || codigo === ATENDER } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    const unidadDeTrabajo: DependenciasGuard[4] = { run: (trabajo) => trabajo() };
    const contexto: DependenciasGuard[5] = { current: () => ({ tenantId: TENANT }), run: (_alcance, trabajo) => trabajo() };
    app.useGlobalGuards(new PrincipalDePrueba(), new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG));
    app.setGlobalPrefix('v1');
    await app.init();
  });

  afterAll(() => app?.close());

  beforeEach(() => {
    permisosDelActor = [REGISTRAR, ATENDER];
    repositorio = new RepositorioSolicitudesArcoMemoria();
    auditoria = new AuditoriaMemoria();
    eventos = new PublicadorMemoria();
    documentos = new DocumentosMemoria();
    contador = new ContadorMemoria();
    documentos.disponible(ARCHIVO, SOLICITUD);
  });

  it('sin plat.arco.registrar no registra; sin plat.arco.atender no lista ni ve el detalle; los dos exigen aal2', async () => {
    permisosDelActor = [ATENDER];
    expect([(await registrar()).status, (await registrar()).body.codigo]).toEqual([403, 'SIN_PERMISO']);

    permisosDelActor = [REGISTRAR];
    const consultas = await Promise.all([conSede(http().get('/v1/aud/arco')), conSede(http().get(`/v1/aud/arco/${SOLICITUD}`))]);
    expect(consultas.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual([
      [403, 'SIN_PERMISO'],
      [403, 'SIN_PERMISO'],
    ]);

    permisosDelActor = [REGISTRAR, ATENDER];
    const sinMfa = await Promise.all([registrar().set('x-prueba-aal', 'aal1'), conSede(http().get('/v1/aud/arco').set('x-prueba-aal', 'aal1'))]);
    expect(sinMfa.map((respuesta) => respuesta.status)).toEqual([401, 401]);
    expect([repositorio.guardadas.size, auditoria.entradas, eventos.eventos]).toEqual([0, [], []]);
  });

  it('TR-CA-217: registra y devuelve número, vencimiento y fechas de alerta; el reintento igual devuelve la misma y otro pedido con ese id, 409', async () => {
    const primera = await registrar();
    const repetida = await registrar();
    const distinta = await registrar({ derecho: 'OPOSICION' });

    expect(primera.status).toBe(201);
    expect(primera.body).toEqual({
      id: SOLICITUD,
      numero: 'ARCO-2026-00001',
      derecho: 'ACCESO',
      canal: 'CORREO',
      estado: 'REGISTRADA',
      recibida_en: '2026-10-12',
      plazo_dias_habiles: 20,
      vence_en: '2026-11-04',
      alerta_50_en: '2026-10-23',
      alerta_80_en: '2026-10-30',
      creado_en: AHORA.toISOString(),
    });
    expect([repetida.status, repetida.body.numero]).toEqual([201, 'ARCO-2026-00001']);
    expect([distinta.status, distinta.body.codigo]).toEqual([409, 'SOLICITUD_ARCO_DISTINTA']);
    expect(eventos.eventos).toHaveLength(1);
  });

  it('sin recibida_en toma hoy en hora de Perú', async () => {
    const respuesta = await registrar({ recibida_en: undefined });
    expect([respuesta.status, respuesta.body.recibida_en]).toEqual([201, '2026-10-12']);
  });

  it.each([
    ['fecha de recepción futura', { recibida_en: '2026-10-13' }, 'RECEPCION_FUTURA'],
    ['canal CORREO sin correo', { titular: { tipo_documento: 'DNI', numero_documento: '45678912', nombre: 'Juana Quispe' } }, 'CORREO_TITULAR_REQUERIDO'],
    ['sin documento de identidad', { documento_archivo_id: undefined }, 'DOCUMENTO_IDENTIDAD_INVALIDO'],
    ['descripción corta', { descripcion: 'corta' }, 'ARCO_INVALIDO'],
  ])('%s responde 422 y no registra nada', async (_caso, cambios, codigo) => {
    const respuesta = await registrar(cambios);
    expect([respuesta.status, respuesta.body.codigo]).toEqual([422, codigo]);
    expect(repositorio.guardadas.size).toBe(0);
  });

  it('un cuerpo mal formado responde 400 SOLICITUD_INVALIDA', async () => {
    const respuesta = await registrar({ id: 'no-es-uuid', canal: 'PORTAL' });
    expect([respuesta.status, respuesta.body.codigo, respuesta.body.errores]).toEqual([400, 'SOLICITUD_INVALIDA', ['id', 'canal']]);
  });

  it('lista con filtros y días hábiles restantes; el detalle trae titular, documento y alertas', async () => {
    await registrar();
    const listado = await conSede(http().get('/v1/aud/arco?derecho=ACCESO&vencidas=false&pagina=1&tamano=10'));
    const vacio = await conSede(http().get('/v1/aud/arco?estado=CERRADA'));
    const detalle = await conSede(http().get(`/v1/aud/arco/${SOLICITUD}`));

    expect(listado.status).toBe(200);
    // Del 13/10 al 04/11 con sábado hábil: 20 días.
    expect(listado.body).toMatchObject({ total: 1, items: [{ numero: 'ARCO-2026-00001', dias_habiles_restantes: 20, vencida: false }] });
    expect(vacio.body).toEqual({ items: [], total: 0 });
    expect(detalle.body).toMatchObject({
      numero: 'ARCO-2026-00001',
      descripcion: 'Quiero saber qué datos míos guardan',
      titular: { tipo_documento: 'DNI', numero_documento: '45678912', nombre: 'Juana Quispe', correo: 'juana@correo.pe' },
      persona_titular_id: null,
      documento_archivo_id: ARCHIVO,
      registrada_por: ANA,
      alertas: [],
      version: 1,
    });
  });

  it('un id que no está en el tenant responde 404; un filtro desconocido, 400', async () => {
    const [noExiste, filtro] = await Promise.all([conSede(http().get(`/v1/aud/arco/${SOLICITUD}`)), conSede(http().get('/v1/aud/arco?vencidas=si'))]);
    expect([noExiste.status, noExiste.body.codigo]).toEqual([404, 'SOLICITUD_ARCO_NO_ENCONTRADA']);
    expect([filtro.status, filtro.body.codigo]).toEqual([400, 'SOLICITUD_INVALIDA']);
  });
});
