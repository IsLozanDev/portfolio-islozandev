import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CLOCK } from '@vitrina/plataforma/kernel-infra';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import type { DependenciasAtencionConCorreo } from '../src/application/arco/atender-solicitud-arco.js';
import { ConsultarCumplimientoArco } from '../src/application/arco/consultar-cumplimiento-arco.js';
import { ConsultarSolicitudArco } from '../src/application/arco/consultar-solicitud-arco.js';
import { DecidirSolicitudArco } from '../src/application/arco/decidir-solicitud-arco.js';
import { EjecutarCancelacionArco } from '../src/application/arco/ejecutar-cancelacion-arco.js';
import { IniciarAtencionArco } from '../src/application/arco/iniciar-atencion-arco.js';
import { ListarSolicitudesArco } from '../src/application/arco/listar-solicitudes-arco.js';
import { MarcarEjecucionArco } from '../src/application/arco/marcar-ejecucion-arco.js';
import { ProrrogarSolicitudArco } from '../src/application/arco/prorrogar-solicitud-arco.js';
import { RecolectarAportesArco } from '../src/application/arco/recolectar-aportes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import { ResponderSolicitudArco } from '../src/application/arco/responder-solicitud-arco.js';
import { ArcoController } from '../src/interface/arco.controller.js';
import {
  AlmacenCompiladoMemoria,
  AportanteMemoria,
  CalendarioMemoria,
  CorreoTitularMemoria,
  DocumentosMemoria,
  EjecutorMemoria,
  PlazosMemoria,
  PUNTO_DE_RETORNO_DIRECTO,
  RepositorioAportesMemoria,
  RepositorioCancelacionMemoria,
  RepositorioSolicitudesArcoMemoria,
  TitularesMemoria,
} from './support/arco-memoria.js';
import { AuditoriaMemoria, ContadorMemoria, PublicadorMemoria } from './support/incidentes-memoria.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const SEDE = '0193f3a0-0000-7000-8000-000000000102';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a001';
const ARCHIVO = '0193f3a0-0000-7000-8000-00000000f001';
const COMPILADO = '0193f3a0-0000-7000-8000-00000000c001';
const FUNDAMENTO = 'Se verificó la identidad del titular y corresponde atender su pedido.';
const JUSTIFICACION = 'El producto de ventas todavía no entrega sus datos y hay que esperarlo.';
const REGISTRAR = 'plat.arco.registrar';
const ATENDER = 'plat.arco.atender';
const CANCELAR = 'plat.arco.cancelar';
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

describe('HTTP /v1/aud/arco (specs 64 y 65)', () => {
  let app: INestApplication;
  let permisosDelActor: string[];
  let repositorio: RepositorioSolicitudesArcoMemoria;
  let auditoria: AuditoriaMemoria;
  let eventos: PublicadorMemoria;
  let documentos: DocumentosMemoria;
  let contador: ContadorMemoria;
  let aportes: RepositorioAportesMemoria;
  let correo: CorreoTitularMemoria;
  let almacen: AlmacenCompiladoMemoria;
  let aportantePer: AportanteMemoria;
  let cancelaciones: RepositorioCancelacionMemoria;
  let ejecutorPer: EjecutorMemoria;
  let siguienteClave: number;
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
    const dependencias = (): DependenciasAtencionConCorreo => ({
      unidadDeTrabajo: { run: (trabajo) => trabajo() },
      contexto: { current: () => ({ tenantId: TENANT, actorId: ANA }), run: (_alcance, trabajo) => trabajo() },
      reloj,
      eventos,
      auditoria,
      repositorio,
      correo,
      ids: { next: () => `clave-${(siguienteClave += 1)}` },
    });
    const recolector = () => new RecolectarAportesArco({ aportantes: [aportantePer], aportes, puntoDeRetorno: PUNTO_DE_RETORNO_DIRECTO, avisar: () => undefined });
    // Cada pedido arma el caso de uso con los dobles de la prueba en curso (beforeEach los renueva).
    const conDependencias = (crear: (dependencias: DependenciasAtencionConCorreo) => { ejecutar: (...argumentos: never[]) => unknown }) => ({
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
        { provide: ConsultarSolicitudArco, useValue: conDependencias((d) => new ConsultarSolicitudArco({ ...d, calendario, aportes, cancelaciones })) },
        { provide: ConsultarCumplimientoArco, useValue: conDependencias((d) => new ConsultarCumplimientoArco(d)) },
        { provide: IniciarAtencionArco, useValue: conDependencias((d) => new IniciarAtencionArco({ ...d, recolector: recolector() })) },
        { provide: DecidirSolicitudArco, useValue: conDependencias((d) => new DecidirSolicitudArco(d)) },
        { provide: MarcarEjecucionArco, useValue: conDependencias((d) => new MarcarEjecucionArco(d)) },
        {
          provide: EjecutarCancelacionArco,
          useValue: conDependencias(
            (d) => new EjecutarCancelacionArco({ ...d, ejecutores: [ejecutorPer], cancelaciones, puntoDeRetorno: PUNTO_DE_RETORNO_DIRECTO, avisar: () => undefined }),
          ),
        },
        { provide: ProrrogarSolicitudArco, useValue: conDependencias((d) => new ProrrogarSolicitudArco({ ...d, calendario })) },
        { provide: ResponderSolicitudArco, useValue: conDependencias((d) => new ResponderSolicitudArco({ ...d, aportes, almacen, cancelaciones })) },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async (codigo: string) => [REGISTRAR, ATENDER, CANCELAR].includes(codigo) } as unknown as DependenciasGuard[2];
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
    aportes = new RepositorioAportesMemoria();
    correo = new CorreoTitularMemoria();
    almacen = new AlmacenCompiladoMemoria([COMPILADO]);
    aportantePer = new AportanteMemoria('PER', { estado: 'APORTADO', datos: { nombres: 'Juana' } });
    cancelaciones = new RepositorioCancelacionMemoria();
    ejecutorPer = new EjecutorMemoria('PER', { resultado: 'ANONIMIZADO', detalle: { contactos: 2 } });
    siguienteClave = 0;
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
    expect(listado.body).toMatchObject({
      total: 1,
      items: [
        {
          numero: 'ARCO-2026-00001',
          dias_habiles_restantes: 20,
          vencida: false,
          titular: { tipo_documento: 'DNI', numero_documento: '45678912', nombre: 'Juana Quispe' },
          prorrogada: false,
          respondida_en: null,
        },
      ],
    });
    // La fila no trae el correo del titular ni los aportes: solo el detalle.
    expect(Object.keys(listado.body.items[0].titular)).not.toContain('correo');
    expect(listado.body.items[0]).not.toHaveProperty('aportes');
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

  it('spec 67: abiertas=true filtra las abiertas y abiertas=false las demás; un valor que no es booleano, 400', async () => {
    await registrar();
    const [abiertas, cerradas, invalido] = await Promise.all([
      conSede(http().get('/v1/aud/arco?abiertas=true')),
      conSede(http().get('/v1/aud/arco?abiertas=false')),
      conSede(http().get('/v1/aud/arco?abiertas=si')),
    ]);

    expect([abiertas.body.total, cerradas.body.total, invalido.status]).toEqual([1, 0, 400]);
  });

  it('un id que no está en el tenant responde 404; un filtro desconocido, 400', async () => {
    const [noExiste, filtro] = await Promise.all([conSede(http().get(`/v1/aud/arco/${SOLICITUD}`)), conSede(http().get('/v1/aud/arco?vencidas=si'))]);
    expect([noExiste.status, noExiste.body.codigo]).toEqual([404, 'SOLICITUD_ARCO_NO_ENCONTRADA']);
    expect([filtro.status, filtro.body.codigo]).toEqual([400, 'SOLICITUD_INVALIDA']);
  });

  describe('atención (spec 65)', () => {
    const paso = (ruta: string, cuerpoDelPaso: Record<string, unknown>) => conSede(http().post(`/v1/aud/arco/${SOLICITUD}/${ruta}`).send(cuerpoDelPaso));
    const decision = (version: number, cambios: Record<string, unknown> = {}) =>
      paso('decision', { decision: 'PROCEDE', fundamento: FUNDAMENTO, confirmado: true, version, ...cambios });
    const codigos = (respuestas: request.Response[]) => respuestas.map((respuesta) => [respuesta.status, respuesta.body.codigo]);

    it('sin plat.arco.atender ningún paso ni el cumplimiento responden; sin aal2, tampoco', async () => {
      await registrar();
      const rutas = () => [
        paso('atencion', { version: 1 }),
        decision(1),
        paso('ejecucion', { version: 1 }),
        paso('prorroga', { justificacion: JUSTIFICACION, version: 1 }),
        paso('respuesta', { version: 1 }),
        conSede(http().get('/v1/aud/arco/cumplimiento')),
      ];
      permisosDelActor = [REGISTRAR];
      expect(codigos(await Promise.all(rutas()))).toEqual(Array(6).fill([403, 'SIN_PERMISO']));

      permisosDelActor = [REGISTRAR, ATENDER];
      const sinMfa = await Promise.all(rutas().map((ruta) => ruta.set('x-prueba-aal', 'aal1')));
      expect(sinMfa.map((respuesta) => respuesta.status)).toEqual(Array(6).fill(401));
      expect([repositorio.guardadas.get(SOLICITUD)?.version, aportes.guardados.size]).toEqual([1, 0]);
    });

    it('TR-CA-219: atención, decisión y respuesta devuelven el detalle con los datos de cada aporte, y el compilado sale adjunto', async () => {
      await registrar();
      const iniciada = await paso('atencion', { version: 1 });
      const decidida = await decision(iniciada.body.version);
      const respondida = await paso('respuesta', { version: decidida.body.version });

      expect([iniciada.status, decidida.status, respondida.status]).toEqual([200, 200, 200]);
      expect(iniciada.body).toMatchObject({ estado: 'EN_ATENCION', atencion_iniciada_en: AHORA.toISOString(), decision: null, prorrogada: false });
      expect(iniciada.body.aportes).toEqual([{ aportante: 'PER', estado: 'APORTADO', aportado_en: AHORA.toISOString(), intentos: 1, datos: { nombres: 'Juana' } }]);
      expect(decidida.body).toMatchObject({ estado: 'EN_ATENCION', decision: 'PROCEDE', fundamento: FUNDAMENTO, decidida_por: ANA, decidida_en: AHORA.toISOString() });
      expect(respondida.body).toMatchObject({ estado: 'RESPONDIDA', respondida_en: '2026-10-12', compilado_archivo_id: COMPILADO, dias_habiles_restantes: null });
      expect([...correo.enviados.values()]).toMatchObject([{ plantilla: 'ARCO_RESPUESTA', adjuntos: [{ archivoId: COMPILADO, nombre: 'ARCO-2026-00001.json' }] }]);
      expect(eventos.eventos.map((evento) => evento.eventType)).toEqual(['arco.solicitado', 'arco.respondida']);
    });

    it('la decisión sin confirmado o con fundamento corto responde 422; un cuerpo mal formado, 400', async () => {
      await registrar();
      const { version } = (await paso('atencion', { version: 1 })).body;
      const respuestas = await Promise.all([
        decision(version, { confirmado: undefined, decision: 'IMPROCEDENTE' }),
        decision(version, { fundamento: 'No corresponde', decision: 'IMPROCEDENTE' }),
        decision(version, { decision: 'QUIZAS' }),
        paso('atencion', {}),
        paso('prorroga', { justificacion: 'Falta tiempo', version }),
      ]);

      expect(codigos(respuestas)).toEqual([
        [422, 'CONFIRMACION_REQUERIDA'],
        [422, 'FUNDAMENTO_INVALIDO'],
        [400, 'SOLICITUD_INVALIDA'],
        [400, 'SOLICITUD_INVALIDA'],
        [422, 'JUSTIFICACION_PRORROGA_INVALIDA'],
      ]);
    });

    it('las transiciones inválidas, la ejecución pendiente, la segunda prórroga y una versión vieja responden 409', async () => {
      await registrar({ derecho: 'RECTIFICACION' });
      const sinIniciar = await decision(1);
      const { version: iniciada } = (await paso('atencion', { version: 1 })).body;
      const versionVieja = await decision(1);
      const { version: decidida, estado } = (await decision(iniciada)).body;
      const sinEjecutar = await paso('respuesta', { version: decidida });
      const prorrogada = await paso('prorroga', { justificacion: JUSTIFICACION, version: decidida });
      const otraProrroga = await paso('prorroga', { justificacion: JUSTIFICACION, version: prorrogada.body.version });
      const ejecutada = await paso('ejecucion', { version: prorrogada.body.version });
      const respondida = await paso('respuesta', { version: ejecutada.body.version });
      const cerrada = await paso('atencion', { version: respondida.body.version });

      expect(estado).toBe('EN_EJECUCION');
      expect(codigos([sinIniciar, versionVieja, sinEjecutar, otraProrroga, cerrada])).toEqual([
        [409, 'TRANSICION_ARCO_INVALIDA'],
        [409, 'CONFLICTO_VERSION'],
        [409, 'EJECUCION_PENDIENTE'],
        [409, 'PRORROGA_YA_USADA'],
        [409, 'TRANSICION_ARCO_INVALIDA'],
      ]);
      // RECTIFICACION: 10 días hábiles, del 23/10 al 04/11 con sábado hábil.
      expect(prorrogada.body).toMatchObject({ prorrogada: true, prorroga_justificacion: JUSTIFICACION, vence_original_en: '2026-10-23', vence_en: '2026-11-04' });
      expect([ejecutada.body.ejecutada_en, respondida.body.estado, respondida.body.compilado_archivo_id]).toEqual([AHORA.toISOString(), 'RESPONDIDA', null]);
    });

    it('con un aporte en ERROR, responder con PROCEDE da 409 APORTES_CON_ERROR', async () => {
      aportantePer.fallo = new Error('PER caído');
      await registrar();
      const { version: iniciada, aportes: recolectados } = (await paso('atencion', { version: 1 })).body;
      const { version: decidida } = (await decision(iniciada)).body;
      const respuesta = await paso('respuesta', { version: decidida });

      expect(recolectados).toEqual([{ aportante: 'PER', estado: 'ERROR', aportado_en: null, intentos: 1, datos: null }]);
      expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'APORTES_CON_ERROR']);
    });

    it('GET /cumplimiento devuelve los doce meses del año pedido, o del actual en hora de Perú; un año mal formado, 400', async () => {
      await registrar();
      const [actual, pedido, invalido] = await Promise.all([
        conSede(http().get('/v1/aud/arco/cumplimiento')),
        conSede(http().get('/v1/aud/arco/cumplimiento?anio=2025')),
        conSede(http().get('/v1/aud/arco/cumplimiento?anio=veinte')),
      ]);

      expect([actual.status, actual.body.anio, actual.body.meses.length]).toEqual([200, 2026, 12]);
      expect(actual.body.meses[9]).toEqual({ mes: 10, total: 1, en_plazo: 0, fuera_de_plazo: 0, en_curso: 1, porcentaje_en_plazo: null });
      expect([pedido.body.anio, pedido.body.meses.every((mes: { total: number }) => mes.total === 0)]).toEqual([2025, true]);
      expect([invalido.status, invalido.body.codigo]).toEqual([400, 'SOLICITUD_INVALIDA']);
    });
  });

  describe('cancelación (spec 68)', () => {
    const paso = (ruta: string, cuerpoDelPaso: Record<string, unknown>) => conSede(http().post(`/v1/aud/arco/${SOLICITUD}/${ruta}`).send(cuerpoDelPaso));

    /** Una CANCELACION procedente en EN_EJECUCION; devuelve su versión. */
    async function cancelacionEnEjecucion(): Promise<number> {
      await registrar({ derecho: 'CANCELACION' });
      const iniciada = await paso('atencion', { version: 1 });
      const decidida = await paso('decision', { decision: 'PROCEDE', fundamento: FUNDAMENTO, confirmado: true, version: iniciada.body.version });
      return decidida.body.version;
    }

    it('con plat.arco.cancelar y confirmado ejecuta y el detalle trae el resultado por ejecutor', async () => {
      permisosDelActor = [REGISTRAR, ATENDER, CANCELAR];
      const version = await cancelacionEnEjecucion();

      const respuesta = await paso('cancelacion', { version, confirmado: true });

      expect(respuesta.status).toBe(200);
      expect(respuesta.body).toMatchObject({ estado: 'EN_EJECUCION', ejecutada_en: AHORA.toISOString() });
      expect(respuesta.body.cancelacion).toEqual([{ ejecutor: 'PER', resultado: 'ANONIMIZADO', detalle: { contactos: 2 }, ejecutado_en: AHORA.toISOString(), intentos: 1 }]);
      expect((await conSede(http().get(`/v1/aud/arco/${SOLICITUD}`))).body.cancelacion).toHaveLength(1);
    });

    it('sin plat.arco.cancelar 403; sin aal2 401; sin confirmado 422; con otra versión, de nuevo o por /ejecucion, 409', async () => {
      const version = await cancelacionEnEjecucion();
      expect([(await paso('cancelacion', { version, confirmado: true })).status]).toEqual([403]);

      permisosDelActor = [REGISTRAR, ATENDER, CANCELAR];
      expect((await paso('cancelacion', { version, confirmado: true }).set('x-prueba-aal', 'aal1')).status).toBe(401);
      const sinConfirmar = await paso('cancelacion', { version });
      expect([sinConfirmar.status, sinConfirmar.body.codigo]).toEqual([422, 'CANCELACION_NO_CONFIRMADA']);
      const vieja = await paso('cancelacion', { version: version - 1, confirmado: true });
      expect([vieja.status, vieja.body.codigo]).toEqual([409, 'CONFLICTO_VERSION']);
      const manual = await paso('ejecucion', { version });
      expect([manual.status, manual.body.codigo]).toEqual([409, 'TRANSICION_ARCO_INVALIDA']);
      expect(ejecutorPer.titulares).toEqual([]);

      const ejecutada = await paso('cancelacion', { version, confirmado: true });
      const repetida = await paso('cancelacion', { version: ejecutada.body.version, confirmado: true });
      expect([repetida.status, repetida.body.codigo]).toEqual([409, 'TRANSICION_ARCO_INVALIDA']);
    });
  });
});
