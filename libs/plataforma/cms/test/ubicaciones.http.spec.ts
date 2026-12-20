import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import { BuscarUbicacion } from '../src/application/buscar-ubicacion.js';
import type { LugarEncontrado } from '../src/application/ports/geocodificador.js';
import { BusquedaLimitadaError, DireccionInvalidaError, GeocodificacionNoDisponibleError } from '../src/domain/errores.js';
import { PERMISOS_CMS } from '../src/domain/permisos-cms.js';
import { UbicacionesController } from '../src/interface/ubicaciones.controller.js';

const TENANT = '84000000-0000-7000-8000-000000000001';
const SURCO = '84000000-0000-7000-8000-000000000102';
const ANA = '84000000-0000-7000-8000-000000000901';
const MFA_MAX_EDAD_SEG = 900;
const RUTA = '/v1/cms/ubicaciones/busquedas';
const LA_MAR: LugarEncontrado = { nombre: '1234, Avenida La Mar, Miraflores, Lima, Perú', latitud: -12.116583, longitud: -77.043215 };

/** Hace lo que deja AutenticacionGuard: el principal del token. */
class PrincipalDePrueba implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    contexto.switchToHttp().getRequest().principal = { usuarioId: ANA, tenantId: TENANT, tipo: 'INTERNO', aal: 'aal1', sesionId: 'sesion', amr: [] };
    return true;
  }
}

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

describe('HTTP POST /v1/cms/ubicaciones/busquedas (84h)', () => {
  let app: INestApplication;
  let permisosDelActor: string[];
  let respuesta: () => Promise<LugarEncontrado[]>;
  const direcciones: string[] = [];
  const buscar = (cuerpo: unknown) => request(app.getHttpServer()).post(RUTA).set('X-Sucursal-Id', SURCO).send(cuerpo as object);

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [UbicacionesController],
      providers: [
        {
          provide: BuscarUbicacion,
          useValue: {
            ejecutar: async (direccion: string) => {
              direcciones.push(direccion);
              return respuesta();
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

  afterAll(() => app?.close());

  beforeEach(() => {
    permisosDelActor = [PERMISOS_CMS.consultarPaginas, PERMISOS_CMS.editarPaginas];
    respuesta = async () => [LA_MAR];
    direcciones.length = 0;
  });

  it('responde 200 con los resultados', async () => {
    const { status, body } = await buscar({ direccion: 'Av. La Mar 1234, Miraflores' });
    expect([status, body]).toEqual([200, { resultados: [LA_MAR] }]);
    expect(direcciones).toEqual(['Av. La Mar 1234, Miraflores']);
  });

  it('sin coincidencias responde 200 con la lista vacía', async () => {
    respuesta = async () => [];
    expect((await buscar({ direccion: 'Calle que no existe' })).body).toEqual({ resultados: [] });
  });

  it('sin plat.pagina.editar responde 403 SIN_PERMISO y no llega al caso de uso', async () => {
    permisosDelActor = [PERMISOS_CMS.consultarPaginas];
    const { status, body } = await buscar({ direccion: 'Av. La Mar 1234' });
    expect([status, body.codigo]).toEqual([403, 'SIN_PERMISO']);
    expect(direcciones).toEqual([]);
  });

  it('sin dirección en el cuerpo responde 400 SOLICITUD_INVALIDA', async () => {
    const { status, body } = await buscar({ calle: 'Av. La Mar' });
    expect([status, body]).toEqual([400, { codigo: 'SOLICITUD_INVALIDA', errores: ['direccion'] }]);
  });

  it.each([
    [new DireccionInvalidaError(5, 200), 400, 'DIRECCION_INVALIDA'],
    [new BusquedaLimitadaError(), 429, 'BUSQUEDA_LIMITADA'],
    [new GeocodificacionNoDisponibleError(), 503, 'GEOCODIFICACION_NO_DISPONIBLE'],
  ])('%s responde %i', async (error, estado, codigo) => {
    respuesta = async () => Promise.reject(error);
    const { status, body } = await buscar({ direccion: 'Av. La Mar 1234' });
    expect([status, body.codigo]).toEqual([estado, codigo]);
  });

  it('está en OpenAPI bajo /v1 con 200, 400, 401, 403, 429 y 503', () => {
    const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
    expect(Object.keys(documento.paths)).toEqual([RUTA]);
    expect(Object.keys(documento.paths[RUTA]?.post?.responses ?? {}).sort()).toEqual(['200', '400', '401', '403', '429', '503']);
  });
});
