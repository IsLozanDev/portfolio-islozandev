import 'reflect-metadata';
import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { PermisoGuard } from '@vitrina/plataforma/seguridad';
import request from 'supertest';
import { ConsultarComprobante } from '../src/application/consultar-comprobante.js';
import { EmitirComprobante } from '../src/application/emitir-comprobante.js';
import { EmitirComprobanteAuditado } from '../src/application/emitir-comprobante-auditado.js';
import { EmitirNota } from '../src/application/emitir-nota.js';
import { EntregarComprobante } from '../src/application/entregar-comprobante.js';
import { SolicitarBaja } from '../src/application/solicitar-baja.js';
import type { EmitirComprobanteComando } from '../src/application/ports/comprobante.port.js';
import { ObtenerRepresentacion } from '../src/application/representacion/obtener-representacion.js';
import type { ComunicacionBaja } from '../src/domain/baja/comunicacion-baja.js';
import type { SolicitudBaja } from '../src/domain/baja/solicitud-baja.js';
import type { EstadoFinal } from '../src/domain/comprobante/tipo-comprobante.js';
import { PERMISOS_FE } from '../src/domain/permisos-fe.js';
import { ComprobantesController } from '../src/interface/comprobantes.controller.js';
import { EMPRESA, TENANT_A, TENANT_B, USUARIO, type RelojFijo } from './support/dobles.js';
import { crearDoblesEmision, emisorEn, RUC_CLIENTE, SUCURSAL, type DoblesEmision } from './support/dobles-emision.js';

const MFA_MAX_EDAD_SEG = 900;
const RUTA = '/v1/fe/comprobantes';
const CLAVE = '0193f3a0-0000-7000-8000-00000000c5a1';
const OTRA_CLAVE = '0193f3a0-0000-7000-8000-00000000c5a2';
const ANULACION = { tipo_nota: '01', motivo: 'Anulación de la operación' };
const INTERESES = {
  tipo_nota: '01',
  motivo: 'Intereses por mora',
  lineas: [{ descripcion: 'Intereses', unidad: 'ZZ', cantidad: '1', valor_unitario: '25', afectacion_igv: '10' }],
};
const factura: EmitirComprobanteComando = {
  tipo: 'FACTURA',
  empresaId: EMPRESA,
  sucursalId: SUCURSAL,
  moneda: 'PEN',
  formaPago: 'CONTADO',
  adquirente: { tipoDocumento: 'RUC', numero: RUC_CLIENTE, nombre: 'CLIENTE SAC' },
  lineas: [
    { descripcion: 'Catering', unidad: 'ZZ', cantidad: '1', valorUnitario: '60', afectacionIgv: '10' },
    { descripcion: 'Bebidas', unidad: 'NIU', cantidad: '4', valorUnitario: '10', afectacionIgv: '10' },
  ],
  claveIdempotencia: '0193f3a0-0000-7000-8000-00000000c5f1',
};

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

const DIA_MS = 24 * 60 * 60 * 1000;
const PLAZO_BAJA_DIAS = 7;
const BAJA = { motivo: 'RUC del adquirente errado' };

/** Las solicitudes y comunicaciones de baja en memoria, con la regla de una sola solicitud viva por comprobante. */
class BajasMemoria {
  solicitudes: SolicitudBaja[] = [];
  comunicaciones: ComunicacionBaja[] = [];
  solicitudVivaDe(comprobanteId: string): Promise<SolicitudBaja | null> {
    return Promise.resolve(this.solicitudes.find((solicitud) => solicitud.datos.comprobanteId === comprobanteId && solicitud.datos.estado !== 'RECHAZADA') ?? null);
  }
  ultimaSolicitudDe(comprobanteId: string): Promise<SolicitudBaja | null> {
    return Promise.resolve(this.solicitudes.findLast((solicitud) => solicitud.datos.comprobanteId === comprobanteId) ?? null);
  }
  insertarSolicitud(solicitud: SolicitudBaja): Promise<void> {
    this.solicitudes.push(solicitud);
    return Promise.resolve();
  }
  siguienteCorrelativo(): Promise<number> {
    return Promise.resolve(this.comunicaciones.length + 1);
  }
  insertarComunicacion(comunicacion: ComunicacionBaja): Promise<void> {
    this.comunicaciones.push(comunicacion);
    return Promise.resolve();
  }
}

describe('HTTP /v1/fe/comprobantes/{id}/notas-credito y notas-debito (TR-RF-055 y 056)', () => {
  let app: INestApplication;
  let dobles: DoblesEmision;
  let permisosDelActor: string[];
  let aal: 'aal1' | 'aal2';
  let documento: OpenAPIObject;
  let origenId: string;
  let bajas: BajasMemoria;
  const http = () => request(app.getHttpServer());
  const enTenantA = <Resultado>(trabajo: () => Promise<Resultado>) => dobles.contexto.run({ tenantId: TENANT_A, actorId: USUARIO }, trabajo);
  const emitirNota = (tipo: 'notas-credito' | 'notas-debito', cuerpo: object, id = origenId, clave: string | null = CLAVE) => {
    const solicitud = http().post(`${RUTA}/${id}/${tipo}`).set('X-Sucursal-Id', SUCURSAL);
    return (clave === null ? solicitud : solicitud.set('Idempotency-Key', clave)).send(cuerpo);
  };

  /** Emite la F001-00000100 y la deja con la respuesta de SUNAT. */
  async function facturaRespondida(resultado: EstadoFinal, clave: string): Promise<string> {
    return enTenantA(async () => {
      const { comprobanteId } = await new EmitirComprobante(dobles).emitir({ ...factura, claveIdempotencia: clave });
      await dobles.unidadDeTrabajo.run(async () => {
        const comprobante = await dobles.comprobantes.porId(comprobanteId);
        if (!comprobante) throw new Error('la factura debía existir');
        const version = comprobante.datos.version;
        comprobante.registrarRespuesta(
          { resultado, codigo: '0', descripcion: 'ok', observaciones: [], hash: 'hash' },
          { xmlArchivoId: null, cdrArchivoId: null },
          new Date('2026-11-22T15:30:00Z'),
        );
        await dobles.comprobantes.actualizarRespuesta(comprobante, version);
      });
      return comprobanteId;
    });
  }

  /** Hace lo que deja AutenticacionGuard, con el aal de la prueba. */
  class PrincipalDePrueba implements CanActivate {
    canActivate(contexto: ExecutionContext): boolean {
      const amr = aal === 'aal2' ? [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }] : [];
      contexto.switchToHttp().getRequest().principal = { usuarioId: USUARIO, tenantId: TENANT_A, tipo: 'INTERNO', aal, sesionId: 'sesion', amr };
      return true;
    }
  }

  beforeEach(async () => {
    dobles = crearDoblesEmision();
    dobles.seriesMemoria.series.push(
      { tenantId: TENANT_A, empresaId: EMPRESA, sucursalId: SUCURSAL, tipo: 'NOTA_CREDITO', serie: 'F001', ultimo: 0, activa: true },
      { tenantId: TENANT_A, empresaId: EMPRESA, sucursalId: SUCURSAL, tipo: 'NOTA_DEBITO', serie: 'FD01', ultimo: 0, activa: true },
    );
    permisosDelActor = [PERMISOS_FE.emitir, PERMISOS_FE.notaCredito, PERMISOS_FE.notaDebito, PERMISOS_FE.baja];
    aal = 'aal2';
    const notas = new EmitirNota({ ...dobles, auditoria: dobles.base.auditoria });
    bajas = new BajasMemoria();
    const solicitarBaja = new SolicitarBaja({
      ...dobles,
      auditoria: dobles.base.auditoria,
      plazo: { dias: () => Promise.resolve(PLAZO_BAJA_DIAS) },
      bajas,
      resumenes: { bloquearEmisor: () => Promise.resolve() },
    });
    const modulo = await Test.createTestingModule({
      controllers: [ComprobantesController],
      providers: [
        { provide: EmitirComprobanteAuditado, useValue: {} },
        { provide: ConsultarComprobante, useValue: new ConsultarComprobante({ ...dobles, bajas }) },
        { provide: ObtenerRepresentacion, useValue: {} },
        { provide: EmitirNota, useValue: notas },
        { provide: EntregarComprobante, useValue: {} },
        { provide: SolicitarBaja, useValue: solicitarBaja },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    const resolver = { ejecutar: async () => ({ permisos: permisosDelActor }) } as unknown as DependenciasGuard[1];
    const sensibles = new Set<string>([PERMISOS_FE.configurar, PERMISOS_FE.notaCredito, PERMISOS_FE.baja]);
    const catalogo = { sensible: async (permiso: string) => sensibles.has(permiso) } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    const unidadDeTrabajo: DependenciasGuard[4] = { run: (trabajo) => trabajo() };
    const contexto: DependenciasGuard[5] = { current: () => ({ tenantId: TENANT_A }), run: (_alcance, trabajo) => trabajo() };
    app.useGlobalGuards(new PrincipalDePrueba(), new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG));
    app.setGlobalPrefix('v1');
    await app.init();
    documento = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    origenId = await facturaRespondida('ACEPTADO', '0193f3a0-0000-7000-8000-00000000c5f1');
  });

  afterEach(() => app?.close());

  it('TR-CA-142: NC 01 → 201 por 118,00 en la serie de NC; la misma clave → 200 repetido; con otro cuerpo → 409; un solo bloqueo del origen y una auditoría', async () => {
    const creada = await emitirNota('notas-credito', ANULACION);
    expect(creada.status).toBe(201);
    expect(creada.body).toMatchObject({ numero_formateado: 'F001-00000001', estado: 'PENDIENTE_ENVIO', totales: { total: '118.00' }, repetido: false });

    const repetida = await emitirNota('notas-credito', ANULACION);
    expect([repetida.status, repetida.body.repetido, repetida.body.comprobante_id]).toEqual([200, true, creada.body.comprobante_id]);
    const conflicto = await emitirNota('notas-credito', { ...ANULACION, motivo: 'Otro motivo distinto' });
    expect([conflicto.status, conflicto.body.codigo]).toEqual([409, 'IDEMPOTENCIA_CONFLICTO']);
    expect(dobles.base.auditoria.entradas.map((entrada) => entrada.accion)).toEqual(['fe.comprobante.nota_credito']);
    expect(dobles.comprobantes.bloqueos).toBe(1);
  });

  it('el GET de la nota trae el tipo, el motivo y el origen; el del origen, su saldo', async () => {
    const { body } = await emitirNota('notas-credito', ANULACION);
    const nota = await http().get(`${RUTA}/${body.comprobante_id}`).set('X-Sucursal-Id', SUCURSAL);
    expect(nota.body).toMatchObject({
      tipo: 'NOTA_CREDITO',
      saldo: null,
      nota: { tipo_nota: '01', motivo: 'Anulación de la operación', comprobante_origen_id: origenId, numero_origen: 'F001-00000100' },
    });
    const origen = await http().get(`${RUTA}/${origenId}`).set('X-Sucursal-Id', SUCURSAL);
    expect([origen.body.saldo, origen.body.nota]).toEqual(['0.00', null]);
  });

  it('TR-CA-143: con saldo de 17,70 una NC por 50,00 → 422 con el saldo; tipo 08 → 422 TIPO_NOTA_NO_SOPORTADO', async () => {
    const devolucion = (valor: string) => ({ tipo_nota: '07', motivo: 'Devolución', lineas: [{ descripcion: 'Catering', unidad: 'ZZ', cantidad: '1', valor_unitario: valor, afectacion_igv: '10' }] });
    expect((await emitirNota('notas-credito', devolucion('85'), origenId, OTRA_CLAVE)).status).toBe(201);
    const excede = await emitirNota('notas-credito', devolucion('42.37'));
    expect([excede.status, excede.body]).toEqual([
      422,
      { codigo: 'MONTO_SUPERA_SALDO', mensaje: 'El monto supera el saldo disponible del comprobante (S/ 17,70)' },
    ]);
    const noSoportado = await emitirNota('notas-credito', { tipo_nota: '08', motivo: 'Bonificación' });
    expect([noSoportado.status, noSoportado.body.codigo]).toEqual([422, 'TIPO_NOTA_NO_SOPORTADO']);
  });

  it('SP-17: una NC parcial con precio_unitario suma exactamente lo devuelto', async () => {
    const lineas = Array.from({ length: 5 }, () => ({ descripcion: 'Chicha', unidad: 'NIU', cantidad: '3', precio_unitario: '0.60', afectacion_igv: '10' }));
    const nota = await emitirNota('notas-credito', { tipo_nota: '07', motivo: 'Devolución', lineas });
    expect([nota.status, nota.body.totales?.total]).toEqual([201, '9.00']);
  });

  it('TR-CA-145: una nota sobre una factura RECHAZADA → 409; sobre una de otro tenant o inexistente → 404; cuerpo inválido → 400', async () => {
    const rechazada = await facturaRespondida('RECHAZADO', '0193f3a0-0000-7000-8000-00000000c5f2');
    const sobreRechazada = await emitirNota('notas-credito', ANULACION, rechazada);
    expect([sobreRechazada.status, sobreRechazada.body]).toEqual([409, { codigo: 'ORIGEN_NO_ACEPTADO', mensaje: 'Solo se emiten notas sobre comprobantes aceptados' }]);

    const deB = await dobles.contexto.run({ tenantId: TENANT_B, actorId: USUARIO }, async () => dobles.comprobantes.porId(origenId));
    expect(deB).toBeNull();
    const ausente = await emitirNota('notas-credito', ANULACION, '0193f3a0-0000-7000-8000-0000000000ff');
    expect([ausente.status, ausente.body.codigo]).toEqual([404, 'COMPROBANTE_NO_ENCONTRADO']);

    const corto = await emitirNota('notas-credito', { ...ANULACION, motivo: 'Anul' });
    expect([corto.status, corto.body.errores]).toEqual([400, ['motivo']]);
    expect((await emitirNota('notas-credito', ANULACION, origenId, null)).status).toBe(400);
    expect((await emitirNota('notas-credito', ANULACION, 'no-es-uuid')).status).toBe(400);
  });

  it('SP-20: donde se permite producción, un emisor VERIFICADO no emite notas ni consume número → 409 EMISOR_NO_HABILITADO', async () => {
    dobles.entorno.produccionPermitida = true;
    const pedidos = dobles.seriesMemoria.pedidos;
    for (const [tipo, cuerpo] of [['notas-credito', ANULACION], ['notas-debito', INTERESES]] as const) {
      const rechazada = await emitirNota(tipo, cuerpo);
      expect([rechazada.status, rechazada.body.codigo]).toEqual([409, 'EMISOR_NO_HABILITADO']);
    }
    expect(dobles.seriesMemoria.pedidos).toBe(pedidos);

    dobles.emisores.filas[0] = emisorEn('PRODUCCION');
    expect((await emitirNota('notas-credito', ANULACION)).status).toBe(201);
  });

  it('sin serie de nota con la letra del origen → 422 SERIE_NOTA_NO_CONFIGURADA', async () => {
    dobles.seriesMemoria.series = dobles.seriesMemoria.series.filter((serie) => serie.tipo !== 'NOTA_CREDITO');
    const sinSerie = await emitirNota('notas-credito', ANULACION);
    expect([sinSerie.status, sinSerie.body]).toEqual([
      422,
      { codigo: 'SERIE_NOTA_NO_CONFIGURADA', mensaje: 'Configure una serie de nota de crédito que empiece con F en la sucursal' },
    ]);
  });

  it('la NC exige plat.fe.nota_credito y aal2 (401 step-up); la ND exige plat.fe.nota_debito y acepta aal1', async () => {
    aal = 'aal1';
    const sinMfa = await emitirNota('notas-credito', ANULACION);
    expect([sinMfa.status, sinMfa.body.codigo]).toEqual([401, 'MFA_REQUERIDA']);
    expect(sinMfa.headers['www-authenticate']).toContain('insufficient_user_authentication');

    const debito = await emitirNota('notas-debito', INTERESES, origenId, OTRA_CLAVE);
    expect(debito.status).toBe(201);
    expect(debito.body).toMatchObject({ numero_formateado: 'FD01-00000001', totales: { igv: '4.50', total: '29.50' } });
    expect(dobles.base.auditoria.entradas.at(-1)?.accion).toBe('fe.comprobante.nota_debito');

    aal = 'aal2';
    permisosDelActor = [PERMISOS_FE.emitir, PERMISOS_FE.notaDebito];
    expect((await emitirNota('notas-credito', ANULACION)).status).toBe(403);
    permisosDelActor = [PERMISOS_FE.emitir, PERMISOS_FE.notaCredito];
    expect((await emitirNota('notas-debito', INTERESES)).status).toBe(403);
  });

  it('OpenAPI documenta las dos rutas con la cabecera, los ejemplos y sus errores', () => {
    const credito = documento.paths[`${RUTA}/{id}/notas-credito`].post;
    const debito = documento.paths[`${RUTA}/{id}/notas-debito`].post;
    expect(Object.keys(credito?.responses ?? {}).sort()).toEqual(['200', '201', '400', '401', '403', '404', '409', '422']);
    expect(Object.keys(debito?.responses ?? {}).sort()).toEqual(['200', '201', '400', '401', '403', '404', '409', '422']);
    expect(credito?.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Idempotency-Key', in: 'header', required: true })]));
    expect(JSON.stringify(credito?.responses['422'])).toContain('MONTO_SUPERA_SALDO');
    expect(JSON.stringify(credito?.responses['409'])).toContain('ORIGEN_NO_ACEPTADO');
    const detalle = (documento.components?.schemas?.ComprobanteDetalleDto ?? {}) as { properties?: Record<string, unknown> };
    expect(Object.keys(detalle.properties ?? {})).toEqual(expect.arrayContaining(['nota', 'saldo']));
  });

  describe('POST /v1/fe/comprobantes/{id}/baja (spec 55, TR-RF-058)', () => {
    const darDeBaja = (cuerpo: object = BAJA, id = origenId) => http().post(`${RUTA}/${id}/baja`).set('X-Sucursal-Id', SUCURSAL).send(cuerpo);

    it('factura aceptada → 202 por la vía BAJA con su comunicación RA, una auditoría fe.comprobante.baja y fe.baja.solicitada', async () => {
      const respuesta = await darDeBaja();
      expect(respuesta.status).toBe(202);
      expect(respuesta.body).toMatchObject({ comprobante_id: origenId, via: 'BAJA', estado: 'SOLICITADA', motivo: BAJA.motivo });
      expect(bajas.comunicaciones).toHaveLength(1);
      expect(dobles.base.auditoria.entradas.at(-1)).toMatchObject({ accion: 'fe.comprobante.baja', entidadId: origenId });
      expect(dobles.base.publicador.eventos.map((evento) => evento.eventType)).toContain('fe.baja.solicitada');
      const detalle = await http().get(`${RUTA}/${origenId}`).set('X-Sucursal-Id', SUCURSAL);
      expect(detalle.body.baja).toMatchObject({ estado: 'SOLICITADA', motivo: BAJA.motivo });
    });

    it('una segunda baja con la solicitud viva → 409 BAJA_EN_CURSO; sobre una factura RECHAZADA → 409 COMPROBANTE_NO_ACEPTADO', async () => {
      expect((await darDeBaja()).status).toBe(202);
      const segunda = await darDeBaja();
      expect([segunda.status, segunda.body.codigo]).toEqual([409, 'BAJA_EN_CURSO']);
      const rechazada = await facturaRespondida('RECHAZADO', '0193f3a0-0000-7000-8000-00000000c5f3');
      const sobreRechazada = await darDeBaja(BAJA, rechazada);
      expect([sobreRechazada.status, sobreRechazada.body.codigo]).toEqual([409, 'COMPROBANTE_NO_ACEPTADO']);
    });

    it('TR-CA-149: fuera de plat.fe.plazo_baja_dias → 422 que sugiere la NC tipo 01; con una nota viva → 422 COMPROBANTE_CON_NOTAS', async () => {
      const reloj = dobles.reloj as RelojFijo;
      reloj.instante = new Date(reloj.instante.getTime() + (PLAZO_BAJA_DIAS + 1) * DIA_MS);
      const vencida = await darDeBaja();
      expect([vencida.status, vencida.body]).toEqual([422, { codigo: 'PLAZO_BAJA_VENCIDO', mensaje: 'El plazo para dar de baja venció. Emita una nota de crédito tipo 01' }]);

      reloj.instante = new Date(reloj.instante.getTime() - (PLAZO_BAJA_DIAS + 1) * DIA_MS);
      expect((await emitirNota('notas-credito', ANULACION)).status).toBe(201);
      const conNota = await darDeBaja();
      expect([conNota.status, conNota.body.codigo]).toEqual([422, 'COMPROBANTE_CON_NOTAS']);
    });

    it('exige plat.fe.baja (403) y aal2 (401 step-up); el motivo va de 5 a 100 caracteres (400)', async () => {
      aal = 'aal1';
      const sinMfa = await darDeBaja();
      expect([sinMfa.status, sinMfa.body.codigo]).toEqual([401, 'MFA_REQUERIDA']);
      aal = 'aal2';
      permisosDelActor = [PERMISOS_FE.emitir];
      expect((await darDeBaja()).status).toBe(403);
      permisosDelActor = [PERMISOS_FE.baja];
      expect((await darDeBaja({ motivo: 'Mal' })).status).toBe(400);
      expect((await darDeBaja({ motivo: 'x'.repeat(101) })).status).toBe(400);
      expect(bajas.solicitudes).toEqual([]);
    });

    it('OpenAPI documenta la ruta con 202 y sus errores', () => {
      const ruta = documento.paths[`${RUTA}/{id}/baja`].post;
      expect(Object.keys(ruta?.responses ?? {}).sort()).toEqual(['202', '400', '401', '403', '404', '409', '422']);
      expect(JSON.stringify(ruta?.responses['422'])).toContain('PLAZO_BAJA_VENCIDO');
    });
  });
});
