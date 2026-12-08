import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { FABRICA_ESCRITOR_REGISTRO } from '../src/application/ports/escritor-registro-ventas.js';
import { EVENTO_AUDITORIA_REGISTRO_ERROR, ExportarRegistroVentas } from '../src/application/registro-ventas/exportar-registro-ventas.js';
import { MAXIMO_FILAS_EXPORTACION } from '../src/domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../src/domain/permisos-fe.js';
import { fabricaEscritorRegistro } from '../src/infrastructure/fabrica-escritor-registro.js';
import { SIN_OPERACIONES, SIN_TIPO_DE_CAMBIO } from '../src/infrastructure/xlsx/escritor-registro-ventas.xlsx.js';
import { RegistroVentasController } from '../src/interface/registro-ventas.controller.js';
import { RUC_EMPRESA } from './support/certificados.js';
import { EMPRESA, EMPRESA_DE_B, EMPRESA_INACTIVA, TENANT_A, USUARIO } from './support/dobles.js';
import { comprobanteDelRegistro, crearDoblesRegistroVentas, type DoblesRegistroVentas } from './support/dobles-registro-ventas.js';

const MFA_MAX_EDAD_SEG = 900;
const RUTA = '/v1/fe/registro-ventas';
const SUCURSAL = '0193f3a0-0000-7000-8000-0000000005a1';
const NOVIEMBRE = { empresa_id: EMPRESA, periodo: '2026-11' };
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NOMBRE_TXT = `LE${RUC_EMPRESA}20261100140400021112.txt`;
const NOMBRE_TXT_VACIO = `LE${RUC_EMPRESA}20270100140400021012.txt`;
const CAMPOS_DEL_ANEXO = 33;
const CLIENTE = { tipoDocumento: 'DNI', numero: '45678912', nombre: 'ANA PÉREZ' };

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

function cuerpoBinario(respuesta: request.Response, terminar: (error: Error | null, cuerpo: Buffer) => void): void {
  const flujo = respuesta as unknown as NodeJS.ReadableStream;
  const partes: Buffer[] = [];
  flujo.on('data', (parte: Buffer) => partes.push(parte));
  flujo.on('end', () => terminar(null, Buffer.concat(partes)));
}

async function leerLibro(cuerpo: Buffer): Promise<ExcelJS.Workbook> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(cuerpo as never);
  return libro;
}

/** Valores de la hoja sin la fila del encabezado. */
function filasDe(libro: ExcelJS.Workbook, hoja: string): unknown[][] {
  const filas: unknown[][] = [];
  libro.getWorksheet(hoja)?.eachRow((fila, numero) => {
    if (numero > 1) filas.push((fila.values as unknown[]).slice(1));
  });
  return filas;
}

describe('HTTP /v1/fe/registro-ventas (spec 119)', () => {
  let app: INestApplication;
  let dobles: DoblesRegistroVentas;
  let permisosDelActor: string[];
  let aalDelActor: string;
  let documento: OpenAPIObject;
  const servidor = () => request(app.getHttpServer());
  const pedir = (consulta: Record<string, string>) => servidor().get(RUTA).set('X-Sucursal-Id', SUCURSAL).query(consulta);
  const descargar = (consulta: Record<string, string>) => pedir(consulta).buffer(true).parse(cuerpoBinario);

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

  function sembrarNoviembre(): void {
    dobles.lectura.agregar(
      EMPRESA,
      comprobanteDelRegistro({ numero: 1, fechaEmision: '2026-11-03' }),
      comprobanteDelRegistro({ numero: 2, fechaEmision: '2026-11-04', estado: 'ACEPTADO_CON_OBSERVACIONES', moneda: 'USD', tipoCambio: '3.750' }),
      comprobanteDelRegistro({ numero: 3, fechaEmision: '2026-11-05', estado: 'ANULADO' }),
      comprobanteDelRegistro({ tipo: '03', serie: 'B001', numero: 1, fechaEmision: '2026-11-06', adquirente: CLIENTE }),
      comprobanteDelRegistro({ numero: 4, fechaEmision: '2026-11-07', moneda: 'USD', tipoCambio: null }),
      comprobanteDelRegistro({ tipo: '07', numero: 1, fechaEmision: '2026-11-20', origen: { tipo: '01', serie: 'F001', numero: 1, fechaEmision: '2026-11-03' } }),
      comprobanteDelRegistro({ numero: 5, fechaEmision: '2026-11-21', estado: 'RECHAZADO' }),
      comprobanteDelRegistro({ numero: 6, fechaEmision: '2026-11-22', estado: 'PENDIENTE_ENVIO' }),
      comprobanteDelRegistro({ numero: 7, fechaEmision: '2026-11-23', estado: 'ENVIADO' }),
      comprobanteDelRegistro({ numero: 8, fechaEmision: '2026-10-31' }),
      comprobanteDelRegistro({ numero: 9, fechaEmision: '2026-12-01' }),
    );
  }

  beforeEach(async () => {
    dobles = crearDoblesRegistroVentas();
    permisosDelActor = [PERMISOS_FE.registroVentas];
    aalDelActor = 'aal2';
    sembrarNoviembre();
    const modulo = await Test.createTestingModule({
      controllers: [RegistroVentasController],
      providers: [
        { provide: ExportarRegistroVentas, useValue: new ExportarRegistroVentas(dobles) },
        { provide: FABRICA_ESCRITOR_REGISTRO, useValue: fabricaEscritorRegistro },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async (permiso: string) => permiso === PERMISOS_FE.registroVentas } as unknown as DependenciasGuard[2];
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

  it('TR-CA-161: el TXT trae una línea por incluido, de 33 campos, en CRLF, con el nombre de la norma y queda auditado', async () => {
    const respuesta = await descargar({ ...NOVIEMBRE, formato: 'SIRE_TXT' });

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(respuesta.headers['content-disposition']).toBe(`attachment; filename="${NOMBRE_TXT}"`);
    const texto = (respuesta.body as Buffer).toString('utf8');
    expect(texto.endsWith('\r\n')).toBe(true);
    const lineas = texto.split('\r\n').slice(0, -1);
    expect(lineas).toHaveLength(6);
    expect(lineas.every((linea) => linea.split('|').length === CAMPOS_DEL_ANEXO)).toBe(true);
    expect(lineas.map((linea) => linea.split('|').slice(6, 9).join('-'))).toEqual(['01-F001-1', '01-F001-2', '01-F001-3', '03-B001-1', '01-F001-4', '07-F001-1']);
    expect(lineas[3].split('|').slice(10, 13)).toEqual(['1', '45678912', 'ANA PÉREZ']);
    expect(lineas[5].split('|').slice(25, 32)).toEqual(['-118.00', 'PEN', '', '03/11/2026', '01', 'F001', '1']);
    expect(dobles.auditoria.entradas).toEqual([
      expect.objectContaining({
        accion: PERMISOS_FE.registroVentas,
        despues: { empresaId: EMPRESA, periodo: '2026-11', formato: 'SIRE_TXT', filas: 6, excluidos: 2 },
      }),
    ]);
  });

  it('TR-CA-161: el XLSX trae N filas en «Detalle» con el estado y el marcador sin tipo de cambio, y el «Resumen» en PEN', async () => {
    const respuesta = await descargar({ ...NOVIEMBRE, formato: 'XLSX' });

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers['content-type']).toBe(TIPO_XLSX);
    expect(respuesta.headers['content-disposition']).toBe(`attachment; filename="registro-ventas-${RUC_EMPRESA}-2026-11.xlsx"`);
    const libro = await leerLibro(respuesta.body as Buffer);
    const detalle = filasDe(libro, 'Detalle');
    expect(detalle).toHaveLength(6);
    expect(detalle.map((fila) => fila[5])).toEqual(['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'ANULADO', 'ACEPTADO', 'ACEPTADO', 'ACEPTADO']);
    expect(detalle.map((fila) => fila[15])).toEqual([undefined, 3.75, undefined, undefined, SIN_TIPO_DE_CAMBIO, undefined]);
    expect(detalle[5].slice(13, 20)).toEqual([-118, 'PEN', undefined, '03/11/2026', '01', 'F001', 1]);

    const resumen = filasDe(libro, 'Resumen');
    expect(resumen.slice(0, 4)).toEqual([
      ['01 Factura', 4, 475, 0, 0, 85.5, 560.5],
      ['03 Boleta', 1, 100, 0, 0, 18, 118],
      ['07 Nota de crédito', 1, -100, 0, 0, -18, -118],
      ['Total', 6],
    ]);
    expect(resumen).toEqual(expect.arrayContaining([['Pendientes de respuesta de SUNAT (no incluidos)', 2], ['En moneda extranjera sin tipo de cambio (no suman en PEN)', 1]]));
  });

  it('TR-CA-162: un periodo sin comprobantes da un TXT vacío con 0 en el nombre y un XLSX con «Sin operaciones»', async () => {
    const txt = await descargar({ ...NOVIEMBRE, periodo: '2027-01', formato: 'SIRE_TXT' });
    const xlsx = await descargar({ ...NOVIEMBRE, periodo: '2027-01', formato: 'XLSX' });

    expect([txt.status, (txt.body as Buffer).length]).toEqual([200, 0]);
    expect(txt.headers['content-disposition']).toBe(`attachment; filename="${NOMBRE_TXT_VACIO}"`);
    const libro = await leerLibro(xlsx.body as Buffer);
    expect(filasDe(libro, 'Detalle')).toEqual([]);
    expect(filasDe(libro, 'Resumen')[0]).toEqual([SIN_OPERACIONES]);
    expect(dobles.auditoria.entradas.map((entrada) => (entrada.despues as { filas: number }).filas)).toEqual([0, 0]);
  });

  it(`más de ${MAXIMO_FILAS_EXPORTACION} filas → 422 EXPORTACION_DEMASIADO_GRANDE sin auditar ni recorrer`, async () => {
    dobles.lectura.incluidosForzados = MAXIMO_FILAS_EXPORTACION + 1;

    const respuesta = await pedir({ ...NOVIEMBRE, formato: 'SIRE_TXT' });

    expect([respuesta.status, respuesta.body.codigo]).toEqual([422, 'EXPORTACION_DEMASIADO_GRANDE']);
    expect([dobles.auditoria.entradas.length, dobles.lectura.recorridos]).toEqual([0, 0]);
  });

  it('periodo mal formado → 422; empresa de otro tenant o sin emisor → 404; formato o empresa inválidos → 400; nada se audita', async () => {
    const periodo = await pedir({ ...NOVIEMBRE, periodo: '2026-13', formato: 'XLSX' });
    const deOtroTenant = await pedir({ empresa_id: EMPRESA_DE_B, periodo: '2026-11', formato: 'XLSX' });
    const sinEmisor = await pedir({ empresa_id: EMPRESA_INACTIVA, periodo: '2026-11', formato: 'XLSX' });
    const formato = await pedir({ ...NOVIEMBRE, formato: 'CSV' });
    const empresa = await pedir({ empresa_id: 'no-uuid', periodo: '2026-11', formato: 'XLSX' });

    expect([periodo.status, periodo.body.codigo]).toEqual([422, 'PERIODO_INVALIDO']);
    expect([deOtroTenant.status, deOtroTenant.body.codigo]).toEqual([404, 'EMPRESA_NO_ENCONTRADA']);
    expect([sinEmisor.status, sinEmisor.body.codigo]).toEqual([404, 'EMISOR_NO_ENCONTRADO']);
    expect([formato.status, empresa.status]).toEqual([400, 400]);
    expect(dobles.auditoria.entradas).toEqual([]);
  });

  it('sin plat.fe.registro_ventas → 403 aunque pueda exportar el monitor; con él y aal1 → 401', async () => {
    permisosDelActor = [PERMISOS_FE.exportar, PERMISOS_FE.monitorear];
    const sinPermiso = await pedir({ ...NOVIEMBRE, formato: 'SIRE_TXT' });
    permisosDelActor = [PERMISOS_FE.registroVentas];
    aalDelActor = 'aal1';
    const conAal1 = await pedir({ ...NOVIEMBRE, formato: 'SIRE_TXT' });

    expect([sinPermiso.status, sinPermiso.body.codigo]).toEqual([403, 'SIN_PERMISO']);
    expect(conAal1.status).toBe(401);
    expect(dobles.auditoria.entradas).toEqual([]);
  });

  it('si la auditoría no responde → 503 AUDITORIA_NO_DISPONIBLE en JSON, sin archivo; el aviso no lleva datos del adquirente', async () => {
    dobles.auditoria.registrar = () => Promise.reject(new Error(`caída con ${CLIENTE.numero} ${CLIENTE.nombre}`));

    const respuesta = await pedir({ ...NOVIEMBRE, formato: 'SIRE_TXT' });

    expect([respuesta.status, respuesta.body.codigo]).toEqual([503, 'AUDITORIA_NO_DISPONIBLE']);
    expect(respuesta.headers['content-disposition']).toBeUndefined();
    expect(dobles.lectura.recorridos).toBe(0);
    expect(dobles.avisos).toEqual([{ mensaje: EVENTO_AUDITORIA_REGISTRO_ERROR, datos: { error: 'Error' } }]);
    expect(JSON.stringify(dobles.avisos)).not.toMatch(new RegExp(`${CLIENTE.numero}|${CLIENTE.nombre}`));
  });

  it('OpenAPI documenta la ruta bajo /v1 con sus parámetros, X-Sucursal-Id y los códigos de error', () => {
    const operacion = documento.paths[RUTA]?.get;

    expect(Object.keys(operacion?.responses ?? {}).sort()).toEqual(['200', '400', '401', '403', '404', '422', '503']);
    expect(operacion?.parameters?.map((parametro) => (parametro as { name: string }).name).sort()).toEqual(['X-Sucursal-Id', 'empresa_id', 'formato', 'periodo']);
  });
});
