import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import request from 'supertest';
import { ConsultarComprobante } from '../src/application/consultar-comprobante.js';
import { EmitirComprobanteAuditado } from '../src/application/emitir-comprobante-auditado.js';
import { EmitirNota } from '../src/application/emitir-nota.js';
import { EntregarComprobante } from '../src/application/entregar-comprobante.js';
import { SolicitarBaja } from '../src/application/solicitar-baja.js';
import { ObtenerRepresentacion } from '../src/application/representacion/obtener-representacion.js';
import { PERMISOS_FE } from '../src/domain/permisos-fe.js';
import { ComprobantesController } from '../src/interface/comprobantes.controller.js';
import { ADQUIRENTE_ANDINA, CORREO_ANDINA, crearDoblesEntrega } from './support/dobles-entrega.js';
import { SUCURSAL } from './support/dobles-emision.js';
import { TENANT_A, USUARIO } from './support/dobles.js';

const MFA_MAX_EDAD_SEG = 900;
const RUTA = '/v1/fe/comprobantes';
const CLAVE = '0193f3a0-0000-7000-8000-00000000cc01';

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

describe('HTTP POST /v1/fe/comprobantes/{id}/entrega (spec 59)', () => {
  let app: INestApplication;
  let dobles: ReturnType<typeof crearDoblesEntrega>;
  let permisosDelActor: string[];
  let documento: OpenAPIObject;
  const pedir = (comprobanteId: string, cuerpo?: object, clave: string | null = CLAVE) => {
    const solicitud = request(app.getHttpServer()).post(`${RUTA}/${comprobanteId}/entrega`).set('X-Sucursal-Id', SUCURSAL);
    const conClave = clave === null ? solicitud : solicitud.set('Idempotency-Key', clave);
    return cuerpo === undefined ? conClave : conClave.send(cuerpo);
  };

  /** Lo que deja AutenticacionGuard: un usuario interno con aal1 (el reenvío no pide step-up). */
  class PrincipalDePrueba implements CanActivate {
    canActivate(contexto: ExecutionContext): boolean {
      contexto.switchToHttp().getRequest().principal = { usuarioId: USUARIO, tenantId: TENANT_A, tipo: 'INTERNO', aal: 'aal1', sesionId: 'sesion', amr: [] };
      return true;
    }
  }

  beforeEach(async () => {
    dobles = crearDoblesEntrega();
    permisosDelActor = [PERMISOS_FE.entregar];
    const modulo = await Test.createTestingModule({
      controllers: [ComprobantesController],
      providers: [
        { provide: EmitirComprobanteAuditado, useValue: {} },
        { provide: ConsultarComprobante, useValue: {} },
        { provide: ObtenerRepresentacion, useValue: {} },
        { provide: EmitirNota, useValue: {} },
        { provide: EntregarComprobante, useValue: dobles.caso },
        { provide: SolicitarBaja, useValue: {} },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async (permiso: string) => permiso === PERMISOS_FE.configurar } as unknown as DependenciasGuard[2];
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

  it('202 con { entrega_id, mensaje_id, estado } y la entrega auditada como fe.comprobante.entregar', async () => {
    const respuesta = await pedir(dobles.comprobanteId);

    expect(respuesta.status).toBe(202);
    expect(respuesta.body).toEqual({ entrega_id: dobles.entregas.filas[0].id, mensaje_id: dobles.entregas.filas[0].mensajeId, estado: 'ENCOLADO' });
    expect(dobles.auditoria.entradas.map((entrada) => entrada.accion)).toEqual(['fe.comprobante.entregar']);
  });

  it('con correo en el cuerpo manda a ese correo sin cambiar el comprobante', async () => {
    const respuesta = await pedir(dobles.comprobanteId, { correo: 'caja@andina.pe' });

    expect(respuesta.status).toBe(202);
    expect(dobles.notificaciones.comandos[0].destinatario).toEqual({ correo: 'caja@andina.pe' });
    expect((await dobles.comprobantes.porId(dobles.comprobanteId))?.datos.adquirente.correo).toBe(CORREO_ANDINA);
  });

  it('la misma Idempotency-Key no duplica el mensaje: devuelve la misma entrega', async () => {
    const primera = await pedir(dobles.comprobanteId);
    const segunda = await pedir(dobles.comprobanteId);

    expect(segunda.body).toEqual(primera.body);
    expect(dobles.notificaciones.registradas.size).toBe(1);
    expect(dobles.entregas.filas).toHaveLength(1);
  });

  it('409 COMPROBANTE_NO_ENTREGABLE para un comprobante no aceptado', async () => {
    dobles.cambiarComprobante('RECHAZADO');

    const respuesta = await pedir(dobles.comprobanteId);

    expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'COMPROBANTE_NO_ENTREGABLE']);
  });

  it('422 ENTREGA_SIN_DESTINATARIO sin correo en el cuerpo ni en el comprobante', async () => {
    dobles.cambiarComprobante('ACEPTADO', { adquirente: { ...ADQUIRENTE_ANDINA, correo: null, personaId: null } });

    const respuesta = await pedir(dobles.comprobanteId);

    expect([respuesta.status, respuesta.body.codigo]).toEqual([422, 'ENTREGA_SIN_DESTINATARIO']);
    expect(JSON.stringify(respuesta.body)).not.toContain('andina');
  });

  it('400 SOLICITUD_INVALIDA sin Idempotency-Key, con un correo inválido o con un id que no es uuid', async () => {
    for (const respuesta of [
      await pedir(dobles.comprobanteId, undefined, null),
      await pedir(dobles.comprobanteId, { correo: 'no-es-correo' }),
      await pedir('no-es-uuid'),
    ]) {
      expect([respuesta.status, respuesta.body.codigo]).toEqual([400, 'SOLICITUD_INVALIDA']);
    }
    expect(dobles.notificaciones.comandos).toEqual([]);
  });

  it('403 SIN_PERMISO sin plat.fe.entregar, también con plat.fe.emitir y plat.fe.pdf; no es sensible: aal1 alcanza', async () => {
    permisosDelActor = [PERMISOS_FE.emitir, PERMISOS_FE.pdf];

    const respuesta = await pedir(dobles.comprobanteId);

    expect([respuesta.status, respuesta.body.codigo]).toEqual([403, 'SIN_PERMISO']);
    expect(dobles.notificaciones.comandos).toEqual([]);
  });

  it('OpenAPI documenta la ruta bajo /v1 con el encabezado, el cuerpo opcional y sus respuestas', () => {
    const operacion = documento.paths[`${RUTA}/{id}/entrega`].post;

    expect(Object.keys(operacion?.responses ?? {}).sort()).toEqual(['202', '400', '401', '403', '404', '409', '422']);
    expect(operacion?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Idempotency-Key', in: 'header', required: true }),
        expect.objectContaining({ name: 'id', in: 'path' }),
      ]),
    );
    expect(Object.keys((documento.components?.schemas?.EntregaRegistradaDto as { properties?: object })?.properties ?? {}).sort()).toEqual([
      'entrega_id',
      'estado',
      'mensaje_id',
    ]);
  });
});
