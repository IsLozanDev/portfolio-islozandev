import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { ConsultarCatalogoEventos, TipoDeEventoNoEncontradoError, type FiltroEsquemas, type TipoDeEventoCatalogado } from '@vitrina/plataforma/eventos';
import { PERMISO, PermisoGuard } from '@vitrina/plataforma/seguridad';
import { CatalogoController } from '../src/eventos/catalogo.controller.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const CAYMA = '0193f3a0-0000-7000-8000-000000000102';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const REGISTRADO_EN = new Date('2026-12-18T15:00:00.000Z');
const MFA_MAX_EDAD_SEG = 900;
const LARGO_MAXIMO_TIPO = 120;
const ESQUEMA_V1 = { type: 'object', properties: { fecha_hora: { type: 'string' } }, required: ['fecha_hora'] };
const ESQUEMA_V2 = { type: 'object', properties: { fecha_hora: { type: 'string' }, modalidad: { type: 'string' } }, required: ['fecha_hora'] };

const citaCreada: TipoDeEventoCatalogado = {
  tipo: 'cita.creada',
  productor: 'PSI',
  publico: false,
  versiones: [
    { version: 1, esquema: ESQUEMA_V1, registradoEn: REGISTRADO_EN },
    { version: 2, esquema: ESQUEMA_V2, registradoEn: REGISTRADO_EN },
  ],
  consumidores: ['agenda', 'recordatorios'],
};

/** Hace lo que deja AutenticacionGuard: el principal del token. */
class PrincipalDePrueba implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    contexto.switchToHttp().getRequest().principal = { usuarioId: ANA, tenantId: TENANT, tipo: 'INTERNO', aal: 'aal1', sesionId: 'sesion', amr: [] };
    return true;
  }
}

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

describe('HTTP /v1/evt/catalogo (TR-RF-094)', () => {
  let app: INestApplication;
  let permisosDelActor: string[];
  const filtros: FiltroEsquemas[] = [];
  const detalles: string[] = [];
  const consultar = (ruta: string) => request(app.getHttpServer()).get(ruta).set('X-Sucursal-Id', CAYMA);

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [CatalogoController],
      providers: [
        {
          provide: ConsultarCatalogoEventos,
          useValue: {
            listar: async (filtro: FiltroEsquemas) => {
              filtros.push(filtro);
              return [citaCreada];
            },
            detalle: async (tipo: string) => {
              detalles.push(tipo);
              if (tipo !== citaCreada.tipo) throw new TipoDeEventoNoEncontradoError(tipo);
              return citaCreada;
            },
          },
        },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });

    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async () => false } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    const unidadDeTrabajo: DependenciasGuard[4] = { run: (trabajo) => trabajo() };
    const contexto: DependenciasGuard[5] = { current: () => ({ tenantId: TENANT }), run: (_alcance, trabajo) => trabajo() };
    app.useGlobalGuards(new PrincipalDePrueba(), new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG));
    app.setGlobalPrefix('v1');
    await app.init();
  });

  beforeEach(() => {
    permisosDelActor = ['plat.evento.catalogo'];
    filtros.length = 0;
    detalles.length = 0;
  });

  afterAll(() => app?.close());

  it('GET lista cada tipo con productor, versiones y consumidores, sin los esquemas', async () => {
    const respuesta = await consultar('/v1/evt/catalogo?tipo=cita.creada&productor=PSI');

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([
      {
        tipo: 'cita.creada',
        productor: 'PSI',
        publico: false,
        versiones: [
          { schema_version: 1, registrado_en: REGISTRADO_EN.toISOString() },
          { schema_version: 2, registrado_en: REGISTRADO_EN.toISOString() },
        ],
        consumidores: ['agenda', 'recordatorios'],
      },
    ]);
    expect(filtros).toEqual([{ tipo: 'cita.creada', productor: 'PSI' }]);
  });

  it('GET sin filtros consulta todo el catálogo', async () => {
    await consultar('/v1/evt/catalogo');
    expect(filtros).toEqual([{}]);
  });

  it('GET con un filtro inválido da 400 SOLICITUD_INVALIDA', async () => {
    const respuesta = await consultar(`/v1/evt/catalogo?tipo=${'a'.repeat(LARGO_MAXIMO_TIPO + 1)}&productor=`);

    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({ codigo: 'SOLICITUD_INVALIDA', errores: ['tipo', 'productor'] });
    expect(filtros).toEqual([]);
  });

  it('GET :tipo trae el esquema de cada versión', async () => {
    const respuesta = await consultar('/v1/evt/catalogo/cita.creada');

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.versiones).toEqual([
      { schema_version: 1, registrado_en: REGISTRADO_EN.toISOString(), esquema: ESQUEMA_V1 },
      { schema_version: 2, registrado_en: REGISTRADO_EN.toISOString(), esquema: ESQUEMA_V2 },
    ]);
    expect(respuesta.body.consumidores).toEqual(['agenda', 'recordatorios']);
  });

  it('GET :tipo de un tipo que no existe da 404 TIPO_DE_EVENTO_NO_ENCONTRADO', async () => {
    const respuesta = await consultar('/v1/evt/catalogo/cita.anulada');
    expect([respuesta.status, respuesta.body.codigo]).toEqual([404, 'TIPO_DE_EVENTO_NO_ENCONTRADO']);
  });

  it('sin plat.evento.catalogo las 2 rutas dan 403 SIN_PERMISO y no llegan al caso de uso', async () => {
    permisosDelActor = ['plat.evento.consultar'];

    const respuestas = await Promise.all([consultar('/v1/evt/catalogo'), consultar('/v1/evt/catalogo/cita.creada')]);

    expect(respuestas.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual(Array(2).fill([403, 'SIN_PERMISO']));
    expect([...filtros, ...detalles]).toEqual([]);
  });

  it('las 2 rutas exigen plat.evento.catalogo', () => {
    const reflector = new Reflector();
    const permisoDe = (metodo: keyof CatalogoController) => reflector.get(PERMISO, CatalogoController.prototype[metodo]);
    expect([permisoDe('listar'), permisoDe('detalle')]).toEqual(['plat.evento.catalogo', 'plat.evento.catalogo']);
  });

  it('las 2 rutas están en OpenAPI con sus códigos de error', () => {
    const rutas = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build()).paths;
    const codigos = (ruta: string) => Object.keys(rutas[ruta].get?.responses ?? {}).sort();

    expect(Object.keys(rutas).sort()).toEqual(['/v1/evt/catalogo', '/v1/evt/catalogo/{tipo}']);
    expect(codigos('/v1/evt/catalogo')).toEqual(['200', '400', '401', '403']);
    expect(codigos('/v1/evt/catalogo/{tipo}')).toEqual(['200', '400', '401', '403', '404']);
  });
});
