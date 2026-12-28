import 'reflect-metadata';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ObtenerMiContexto } from '../src/application/obtener-mi-contexto.js';
import type { OpcionMenu } from '../src/application/ports/permisos.port.js';
import { MFA_MAX_EDAD_SEG, MiContextoController } from '../src/interface/mi-contexto.controller.js';
import { ANA, Doble, PrincipalDePrueba } from './support/dobles-http.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const SUCURSAL = { id: '0193f3a0-0000-7000-8000-000000000101', empresaId: '0193f3a0-0000-7000-8000-000000000011', codigo: 'CAYMA', nombre: 'Cayma' };
const PERMISOS = ['plat.persona.leer', 'plat.rol.gestionar', 'rest.pedido.ver'];

const opcion = (producto: string, codigo: string, padre: string | null = null): OpcionMenu => ({ producto, codigo, padre, nombre: codigo, ruta: null, icono: null, orden: 1 });
const MENU = [
  opcion('PLAT', 'plat.seguridad'),
  opcion('PLAT', 'plat.seguridad.roles', 'plat.seguridad'),
  opcion('PLAT', 'plat.personas'),
  opcion('REST', 'rest.general'),
  opcion('REST', 'rest.pedidos', 'rest.general'),
];

class PrincipalConTenant extends PrincipalDePrueba {
  override canActivate(contexto: ExecutionContext): boolean {
    super.canActivate(contexto);
    contexto.switchToHttp().getRequest().principal.tenantId = TENANT;
    return true;
  }
}

/** Caso de uso y controlador reales; las lecturas de seg son dobles. */
describe('GET /seg/mi-contexto?producto= (spec SP-03, sin base)', () => {
  let app: INestApplication;
  const resolverPermisos = new Doble();
  const accesoSoporte = new Doble();
  const pedir = (consulta: Record<string, unknown> = {}) => request(app.getHttpServer()).get('/seg/mi-contexto').query(consulta);
  const codigosDe = (cuerpo: { menu: { codigo: string }[] }) => cuerpo.menu.map((fila) => fila.codigo);

  beforeAll(async () => {
    const obtener = new ObtenerMiContexto(
      { run: (trabajo: () => Promise<unknown>) => trabajo() } as never,
      { run: (_alcance: unknown, trabajo: () => Promise<unknown>) => trabajo() } as never,
      { sucursalesAccesibles: async () => [SUCURSAL] } as never,
      { deUsuario: async () => null } as never,
      { recordar: async () => undefined } as never,
      resolverPermisos as never,
      {
        resolver: accesoSoporte as never,
        lectura: {
          permisosDeOpciones: async () =>
            new Map([
              ['plat.seguridad', []],
              ['plat.seguridad.roles', ['plat.rol.gestionar']],
              ['plat.personas', ['plat.persona.leer']],
            ]),
        },
      },
    );
    const modulo = await Test.createTestingModule({
      controllers: [MiContextoController],
      providers: [
        { provide: APP_GUARD, useClass: PrincipalConTenant },
        { provide: MFA_MAX_EDAD_SEG, useValue: 900 },
        { provide: ObtenerMiContexto, useValue: obtener },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    await app.init();
  });

  beforeEach(() => {
    resolverPermisos.reiniciar();
    resolverPermisos.responde({ permisos: PERMISOS, menu: MENU });
    accesoSoporte.reiniciar();
    accesoSoporte.responde(null);
  });

  afterAll(() => app.close());

  it('sin parámetro trae solo el menú de PLAT y los permisos de todos los productos', async () => {
    const respuesta = await pedir().expect(200);
    expect(codigosDe(respuesta.body)).toEqual(['plat.seguridad', 'plat.seguridad.roles', 'plat.personas']);
    expect(respuesta.body.permisos).toEqual(PERMISOS);
  });

  it('?producto=REST trae solo el menú de REST, con los mismos permisos', async () => {
    const respuesta = await pedir({ producto: 'REST' }).expect(200);
    expect(codigosDe(respuesta.body)).toEqual(['rest.general', 'rest.pedidos']);
    expect(respuesta.body.permisos).toEqual(PERMISOS);
  });

  it('la opción no expone el producto: la forma de la respuesta no cambia', async () => {
    const respuesta = await pedir({ producto: 'REST' }).expect(200);
    expect(respuesta.body.menu[1]).toEqual({ codigo: 'rest.pedidos', padre: 'rest.general', nombre: 'rest.pedidos', ruta: null, icono: null, orden: 1 });
  });

  it('el producto no entra en la consulta de permisos: la clave de caché es la misma', async () => {
    await pedir({ producto: 'REST' }).expect(200);
    expect(resolverPermisos.llamadas).toEqual([{ usuarioId: ANA, tenantId: TENANT, sucursalId: SUCURSAL.id }]);
  });

  it('una entrada de caché anterior, sin producto en las opciones, cuenta como PLAT', async () => {
    const anterior = { ...opcion('PLAT', 'plat.personas'), producto: undefined };
    resolverPermisos.responde({ permisos: PERMISOS, menu: [anterior] });
    expect(codigosDe((await pedir().expect(200)).body)).toEqual(['plat.personas']);
    expect(codigosDe((await pedir({ producto: 'REST' }).expect(200)).body)).toEqual([]);
  });

  it('un producto con formato válido y sin opciones da un menú vacío', async () => {
    expect((await pedir({ producto: 'GYM' }).expect(200)).body.menu).toEqual([]);
  });

  it.each(['rest', 'TOOLONG', 'R', '', ['REST', 'PLAT']])('?producto=%j responde 400 PRODUCTO_INVALIDO', async (producto) => {
    const respuesta = await pedir({ producto }).expect(400);
    expect(respuesta.body).toEqual({ codigo: 'PRODUCTO_INVALIDO' });
    expect(resolverPermisos.llamadas).toEqual([]);
  });

  it('en sesión de soporte se filtra por producto y además se quitan las opciones vetadas', async () => {
    accesoSoporte.responde({ accesoId: 'a1', ticket: 'SOP-000245', modo: 'LECTURA', hasta: new Date('2030-01-01T00:00:00Z') });
    const respuesta = await pedir().expect(200);
    expect(codigosDe(respuesta.body)).toEqual(['plat.personas']);
    expect(respuesta.body.permisos).not.toContain('plat.rol.gestionar');
  });
});
