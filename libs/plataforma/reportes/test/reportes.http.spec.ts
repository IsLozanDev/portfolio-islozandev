import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { PERMISO, PermisoGuard } from '@vitrina/plataforma/seguridad';
import { ConsultarReporte } from '../src/application/consultar-reporte.js';
import { EjecutarReporte, type ResultadoReporte, type SolicitudEjecucion } from '../src/application/ejecutar-reporte.js';
import { ListarReportes } from '../src/application/listar-reportes.js';
import {
  AlcanceTenantRequeridoError,
  FiltroInvalidoError,
  ReporteDemasiadoGrandeError,
  ReporteNoEncontradoError,
  SucursalFueraDeAlcanceError,
} from '../src/domain/errores.js';
import { ReportesController } from '../src/interface/reportes.controller.js';
import { definicionPlat } from './support/definiciones.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const SURCO = '0193f3a0-0000-7000-8000-000000000102';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const EJECUTAR = 'plat.reporte.ejecutar';
const CODIGO = 'plat.comprobantes_emitidos';
const MFA_MAX_EDAD_SEG = 900;
const SEPTIEMBRE = { fecha_emision: { desde: '2026-09-01', hasta: '2026-09-30' }, moneda: 'PEN' };

/** Hace lo que deja AutenticacionGuard: el principal del token. */
class PrincipalDePrueba implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    contexto.switchToHttp().getRequest().principal = { usuarioId: ANA, tenantId: TENANT, tipo: 'INTERNO', aal: 'aal1', sesionId: 'sesion', amr: [] };
    return true;
  }
}

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

describe('HTTP /v1/rep/reportes (spec 80)', () => {
  let app: INestApplication;
  let permisosDelActor: string[];
  let fallo: Error | null;
  const ejecuciones: [string, SolicitudEjecucion][] = [];
  const http = () => request(app.getHttpServer());
  const ejecutar = (cuerpo: unknown, codigo = CODIGO) =>
    http()
      .post(`/v1/rep/reportes/${codigo}/ejecutar`)
      .set('X-Sucursal-Id', SURCO)
      .send(cuerpo as object);

  const resultado: ResultadoReporte = {
    columnas: definicionPlat().columnas,
    filas: [{ fecha_emision: '2026-09-15', tipo: '01', serie: 'F001', numero: '1', moneda: 'PEN', estado: 'ACEPTADO', total_gravado: '100.00', igv: '18.00', total: '118.00' }],
    totalFilas: 1_200,
    totales: { total_gravado: '120000.00', igv: '21600.00', total: '141600.00' },
    pagina: 1,
    tamano: 50,
  };

  beforeAll(async () => {
    const lanzarFallo = () => {
      if (fallo) throw fallo;
    };
    const modulo = await Test.createTestingModule({
      controllers: [ReportesController],
      providers: [
        { provide: ListarReportes, useValue: { ejecutar: async () => (lanzarFallo(), [definicionPlat()]) } },
        { provide: ConsultarReporte, useValue: { ejecutar: async () => (lanzarFallo(), definicionPlat()) } },
        {
          provide: EjecutarReporte,
          useValue: {
            ejecutar: async (codigo: string, solicitud: SolicitudEjecucion) => {
              ejecuciones.push([codigo, solicitud]);
              lanzarFallo();
              return resultado;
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
    permisosDelActor = [EJECUTAR, 'plat.reporte.comprobantes_emitidos'];
    fallo = null;
    ejecuciones.length = 0;
  });

  it('sin plat.reporte.ejecutar las tres rutas dan 403 SIN_PERMISO y no llegan al caso de uso', async () => {
    permisosDelActor = ['plat.reporte.comprobantes_emitidos'];
    const respuestas = await Promise.all([
      http().get('/v1/rep/reportes').set('X-Sucursal-Id', SURCO),
      http().get(`/v1/rep/reportes/${CODIGO}`).set('X-Sucursal-Id', SURCO),
      ejecutar({ filtros: SEPTIEMBRE }),
    ]);
    expect(respuestas.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual([
      [403, 'SIN_PERMISO'],
      [403, 'SIN_PERMISO'],
      [403, 'SIN_PERMISO'],
    ]);
    expect(ejecuciones).toEqual([]);
  });

  it('lista los reportes visibles y da el detalle con filtros y columnas', async () => {
    const lista = await http().get('/v1/rep/reportes').set('X-Sucursal-Id', SURCO);
    expect(lista.status).toBe(200);
    expect(lista.body).toEqual([
      { codigo: CODIGO, nombre: 'Comprobantes emitidos', descripcion: expect.any(String), alcance: 'SUCURSAL', formatos: ['XLSX', 'CSV'], datos_personales: false },
    ]);

    const detalle = await http().get(`/v1/rep/reportes/${CODIGO}`).set('X-Sucursal-Id', SURCO);
    expect(detalle.status).toBe(200);
    expect(detalle.body.filtros[1]).toEqual({ nombre: 'moneda', etiqueta: 'Moneda', tipo: 'LISTA', obligatorio: true, opciones: ['PEN', 'USD'] });
    expect(detalle.body.columnas.at(-1)).toEqual({ nombre: 'total', etiqueta: 'Total', tipo: 'MONEDA', total: 'SUMA' });
    expect(detalle.body.columnas[0]).toEqual({ nombre: 'fecha_emision', etiqueta: 'Fecha de emisión', tipo: 'FECHA' });
  });

  it('ejecuta con 200, la página por defecto de 50 y los totales', async () => {
    const respuesta = await ejecutar({ filtros: SEPTIEMBRE });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toMatchObject({ total_filas: 1_200, pagina: 1, tamano: 50, totales: { total: '141600.00' } });
    expect(respuesta.body.filas).toHaveLength(1);
    expect(ejecuciones).toEqual([[CODIGO, { filtros: SEPTIEMBRE, pagina: 1, tamano: 50 }]]);
  });

  it('pagina y tamano fuera de rango dan 400 SOLICITUD_INVALIDA sin llegar al caso de uso', async () => {
    const respuestas = await Promise.all([ejecutar({ filtros: SEPTIEMBRE, tamano: 101 }), ejecutar({ pagina: 0 }), ejecutar({ filtros: [] })]);
    expect(respuestas.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual([
      [400, 'SOLICITUD_INVALIDA'],
      [400, 'SOLICITUD_INVALIDA'],
      [400, 'SOLICITUD_INVALIDA'],
    ]);
    expect(ejecuciones).toEqual([]);
  });

  it.each([
    [new ReporteNoEncontradoError(), 404, 'REPORTE_NO_ENCONTRADO'],
    [new SucursalFueraDeAlcanceError(), 403, 'SUCURSAL_FUERA_DE_ALCANCE'],
    [new AlcanceTenantRequeridoError(), 403, 'ALCANCE_TENANT_REQUERIDO'],
    [new ReporteDemasiadoGrandeError(10_001, 10_000), 422, 'REPORTE_DEMASIADO_GRANDE'],
  ])('%s responde %i %s', async (error, estado, codigo) => {
    fallo = error;
    const respuesta = await ejecutar({ filtros: SEPTIEMBRE });
    expect([respuesta.status, respuesta.body.codigo]).toEqual([estado, codigo]);
  });

  it('un reporte sin su permiso o inexistente da 404 también en el detalle', async () => {
    fallo = new ReporteNoEncontradoError();
    const respuesta = await http().get('/v1/rep/reportes/plat.inexistente').set('X-Sucursal-Id', SURCO);
    expect([respuesta.status, respuesta.body.codigo]).toEqual([404, 'REPORTE_NO_ENCONTRADO']);
  });

  it('FILTRO_INVALIDO responde 422 con el nombre del filtro', async () => {
    fallo = new FiltroInvalidoError('moneda', 'es obligatorio');
    const respuesta = await ejecutar({ filtros: {} });
    expect(respuesta.status).toBe(422);
    expect(respuesta.body).toEqual({ codigo: 'FILTRO_INVALIDO', mensaje: 'El filtro moneda es obligatorio', filtro: 'moneda' });
  });

  it('las tres rutas exigen plat.reporte.ejecutar', () => {
    const reflector = new Reflector();
    const permisoDe = (metodo: 'listar' | 'consultar' | 'ejecutar') => reflector.get(PERMISO, ReportesController.prototype[metodo]);
    expect([permisoDe('listar'), permisoDe('consultar'), permisoDe('ejecutar')]).toEqual([EJECUTAR, EJECUTAR, EJECUTAR]);
  });

  it('las rutas están en OpenAPI con sus códigos de error', () => {
    const documento = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
    const codigos = (ruta: string, metodo: 'get' | 'post') => Object.keys(documento.paths[ruta]?.[metodo]?.responses ?? {}).sort();
    expect(Object.keys(documento.paths).sort()).toEqual(['/v1/rep/reportes', '/v1/rep/reportes/{codigo}', '/v1/rep/reportes/{codigo}/ejecutar']);
    expect(codigos('/v1/rep/reportes', 'get')).toEqual(['200', '401', '403']);
    expect(codigos('/v1/rep/reportes/{codigo}', 'get')).toEqual(['200', '401', '403', '404']);
    expect(codigos('/v1/rep/reportes/{codigo}/ejecutar', 'post')).toEqual(['200', '400', '401', '403', '404', '422']);
  });
});
