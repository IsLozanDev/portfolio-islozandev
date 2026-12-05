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
import { GeneradorRepresentacionPdfkit } from '../src/infrastructure/pdf/generador-representacion.pdfkit.js';
import { ComprobantesController } from '../src/interface/comprobantes.controller.js';
import { crearDoblesRepresentacion, empresaImpresa, VIGENCIA_URL_MS } from './support/dobles-representacion.js';
import { TENANT_A, TENANT_B, USUARIO } from './support/dobles.js';
import { SUCURSAL } from './support/dobles-emision.js';

const MFA_MAX_EDAD_SEG = 900;
const RUTA = '/v1/fe/comprobantes';
const ANCHO_TICKET_PUNTOS = 226.77;
const TIPO_PDF = 'application/pdf';

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

/** Lee el cuerpo binario tal cual (supertest solo junta texto y JSON). */
function cuerpoBinario(respuesta: request.Response, terminar: (error: Error | null, cuerpo: Buffer) => void): void {
  const flujo = respuesta as unknown as NodeJS.ReadableStream;
  const partes: Buffer[] = [];
  flujo.on('data', (parte: Buffer) => partes.push(parte));
  flujo.on('end', () => terminar(null, Buffer.concat(partes)));
}

describe('HTTP /v1/fe/comprobantes/{id}/representacion (spec 53)', () => {
  let app: INestApplication;
  let dobles: ReturnType<typeof crearDoblesRepresentacion>;
  let permisosDelActor: string[];
  let tenantDelActor: string;
  let documento: OpenAPIObject;
  const pedir = (comprobanteId: string, formato?: string) => {
    const solicitud = request(app.getHttpServer()).get(`${RUTA}/${comprobanteId}/representacion`).set('X-Sucursal-Id', SUCURSAL);
    return formato === undefined ? solicitud : solicitud.query({ formato });
  };

  /** Lo que deja AutenticacionGuard: un usuario interno con aal1 (la caja imprime sin step-up). */
  class PrincipalDePrueba implements CanActivate {
    canActivate(contexto: ExecutionContext): boolean {
      contexto.switchToHttp().getRequest().principal = { usuarioId: USUARIO, tenantId: tenantDelActor, tipo: 'INTERNO', aal: 'aal1', sesionId: 'sesion', amr: [] };
      return true;
    }
  }

  beforeEach(async () => {
    dobles = crearDoblesRepresentacion(empresaImpresa({ telefono: '+51987654321' }), new GeneradorRepresentacionPdfkit());
    permisosDelActor = [PERMISOS_FE.pdf];
    tenantDelActor = TENANT_A;
    const modulo = await Test.createTestingModule({
      controllers: [ComprobantesController],
      providers: [
        { provide: EmitirComprobanteAuditado, useValue: {} },
        { provide: ConsultarComprobante, useValue: {} },
        { provide: ObtenerRepresentacion, useValue: dobles.caso },
        { provide: EmitirNota, useValue: {} },
        { provide: EntregarComprobante, useValue: {} },
        { provide: SolicitarBaja, useValue: {} },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async (permiso: string) => permiso === PERMISOS_FE.configurar } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    const unidadDeTrabajo: DependenciasGuard[4] = { run: (trabajo) => trabajo() };
    const contexto: DependenciasGuard[5] = { current: () => ({ tenantId: tenantDelActor }), run: (_alcance, trabajo) => trabajo() };
    // El contexto del tenant lo pone el middleware de la app; aquí, el del principal.
    app.use((_solicitud: unknown, _respuesta: unknown, siguiente: () => void) => {
      dobles.contexto.alcance = { tenantId: tenantDelActor };
      siguiente();
    });
    app.useGlobalGuards(
      new PrincipalDePrueba(),
      new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG),
    );
    app.setGlobalPrefix('v1');
    await app.init();
    documento = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  });

  afterEach(() => app?.close());

  it('TR-CA-155: TICKET80 → 200 application/pdf en línea, de 80 mm de ancho, con el nombre B002-00000125.pdf', async () => {
    const respuesta = await pedir(dobles.boleta.id, 'TICKET80').buffer(true).parse(cuerpoBinario);

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers['content-type']).toBe(TIPO_PDF);
    expect(respuesta.headers['content-disposition']).toBe('inline; filename="B002-00000125.pdf"');
    const pdf = (respuesta.body as Buffer).toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    const [, ancho] = /\/MediaBox \[0 0 ([\d.]+) [\d.]+\]/.exec(pdf) ?? [];
    expect(Number(ancho)).toBeCloseTo(ANCHO_TICKET_PUNTOS, 2);
  });

  it('TR-RN-027: A4 → 200 { url, expira_en } con la URL firmada de ARC que vence a los 900 s o antes', async () => {
    const antes = Date.now();

    const respuesta = await pedir(dobles.boleta.id, 'A4');

    expect(respuesta.status).toBe(200);
    expect(Object.keys(respuesta.body).sort()).toEqual(['expira_en', 'url']);
    expect(respuesta.body.url).toBe(`https://storage.invalid/${dobles.archivos.guardados[0].archivoId}?token=firmado`);
    expect(new Date(respuesta.body.expira_en).getTime() - antes).toBeLessThanOrEqual(VIGENCIA_URL_MS + 1000);
  });

  it('sin formato, con otro formato o con un id que no es uuid → 400 SOLICITUD_INVALIDA', async () => {
    for (const respuesta of [await pedir(dobles.boleta.id), await pedir(dobles.boleta.id, 'A5'), await pedir('no-es-uuid', 'A4')]) {
      expect([respuesta.status, respuesta.body.codigo]).toEqual([400, 'SOLICITUD_INVALIDA']);
    }
    expect(dobles.archivos.guardados).toEqual([]);
  });

  it('RECHAZADO → 409 COMPROBANTE_RECHAZADO', async () => {
    dobles.cambiarEstado('RECHAZADO');

    const respuesta = await pedir(dobles.boleta.id, 'A4');

    expect([respuesta.status, respuesta.body.codigo]).toEqual([409, 'COMPROBANTE_RECHAZADO']);
  });

  it('TR-RNF-010: comprobante de otro tenant o inexistente → 404 COMPROBANTE_NO_ENCONTRADO', async () => {
    tenantDelActor = TENANT_B;
    const deOtro = await pedir(dobles.boleta.id, 'TICKET80');
    tenantDelActor = TENANT_A;
    const inexistente = await pedir('0193f3a0-0000-7000-8000-0000000000ff', 'A4');

    expect([deOtro.status, deOtro.body.codigo]).toEqual([404, 'COMPROBANTE_NO_ENCONTRADO']);
    expect([inexistente.status, inexistente.body.codigo]).toEqual([404, 'COMPROBANTE_NO_ENCONTRADO']);
  });

  it('sin plat.fe.pdf → 403 SIN_PERMISO, también con plat.fe.emitir; plat.fe.pdf no es sensible: aal1 alcanza', async () => {
    permisosDelActor = [PERMISOS_FE.emitir, PERMISOS_FE.consultar];

    const respuesta = await pedir(dobles.boleta.id, 'A4');

    expect([respuesta.status, respuesta.body.codigo]).toEqual([403, 'SIN_PERMISO']);
    expect(dobles.archivos.guardados).toEqual([]);
  });

  it('OpenAPI documenta la ruta bajo /v1 con el formato, los dos tipos de respuesta y sus errores', () => {
    const operacion = documento.paths[`${RUTA}/{id}/representacion`].get;

    expect(Object.keys(operacion?.responses ?? {}).sort()).toEqual(['200', '400', '401', '403', '404', '409']);
    expect(operacion?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'formato', in: 'query', required: true, schema: expect.objectContaining({ enum: ['A4', 'TICKET80'] }) }),
        expect.objectContaining({ name: 'X-Sucursal-Id', in: 'header', required: true }),
      ]),
    );
    const contenido = (operacion?.responses['200'] as { content: Record<string, unknown> }).content;
    expect(Object.keys(contenido).sort()).toEqual(['application/json', TIPO_PDF]);
    expect(JSON.stringify(operacion?.responses['409'])).toContain('COMPROBANTE_RECHAZADO');
    expect(Object.keys((documento.components?.schemas?.RepresentacionUrlDto as { properties?: object })?.properties ?? {}).sort()).toEqual(['expira_en', 'url']);
  });
});
