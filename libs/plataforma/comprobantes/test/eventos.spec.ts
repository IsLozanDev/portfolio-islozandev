import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { EVENTOS_FE, VERSION_ESQUEMA_FE } from '../src/domain/eventos-fe.js';
import { DECLARACIONES_FE, registrarEsquemasFe } from '../src/infrastructure/event-schemas.js';

const EMISOR = '0193f3a0-0000-7000-8000-000000000001';
const EMPRESA = '0193f3a0-0000-7000-8000-000000000002';

const evento = (tipo: string, payload: unknown) => ({
  eventType: tipo,
  aggregateType: 'emisor_fe',
  aggregateId: EMISOR,
  aggregateVersion: 1,
  schemaVersion: VERSION_ESQUEMA_FE,
  payload,
  occurredAt: new Date(),
});

describe('Esquemas de los eventos de FE', () => {
  const validador = new InMemoryEventSchemaValidator();
  registrarEsquemasFe(validador);
  const valida = (tipo: string, payload: unknown) => () => validador.validate(evento(tipo, payload));

  it('registra un esquema por cada evento de FE', () => {
    expect(DECLARACIONES_FE.map((declaracion) => declaracion.tipo).sort()).toEqual(Object.values(EVENTOS_FE).sort());
  });

  it('fe.emisor.verificado y fe.emisor.produccion_habilitada rechazan token, usuario o URL; fe.prueba.solicitada exige un número', () => {
    const carga = { emisor_id: EMISOR, empresa_id: EMPRESA, proveedor: 'NUBEFACT' };
    for (const tipo of [EVENTOS_FE.emisorVerificado, EVENTOS_FE.produccionHabilitada]) {
      expect(valida(tipo, carga)).not.toThrow();
      expect(valida(tipo, { ...carga, token: 'x' })).toThrow();
      expect(valida(tipo, { ...carga, url_proveedor: 'https://api.nubefact.com/api/v1/x' })).toThrow();
    }
    expect(valida(EVENTOS_FE.pruebaSolicitada, { emisor_id: EMISOR, numero_prueba: 1 })).not.toThrow();
    expect(valida(EVENTOS_FE.pruebaSolicitada, { emisor_id: EMISOR, numero_prueba: 0 })).toThrow();
  });

  it('fe.emisor.configurado acepta su carga y rechaza campos de más (usuario o clave)', () => {
    const carga = { emisor_id: EMISOR, empresa_id: EMPRESA, proveedor: 'SIMULADO', ambiente: 'BETA' };
    expect(valida(EVENTOS_FE.emisorConfigurado, carga)).not.toThrow();
    expect(valida(EVENTOS_FE.emisorConfigurado, { ...carga, clave: 'x' })).toThrow();
    expect(valida(EVENTOS_FE.emisorConfigurado, { ...carga, usuario_proveedor: 'MODDATOS' })).toThrow();
    expect(valida(EVENTOS_FE.emisorConfigurado, { ...carga, ambiente: 'PRUEBA' })).toThrow();
  });

  it('fe.certificado.por_vencer acepta días negativos (vencido) y rechaza un RUC inválido', () => {
    const carga = { emisor_id: EMISOR, empresa_id: EMPRESA, ruc: '20601234561', vence_en: '2026-11-05T05:00:00.000Z', dias_restantes: -2 };
    expect(valida(EVENTOS_FE.certificadoPorVencer, carga)).not.toThrow();
    expect(valida(EVENTOS_FE.certificadoPorVencer, { ...carga, ruc: '123' })).toThrow();
    expect(valida(EVENTOS_FE.certificadoPorVencer, { ...carga, pfx: 'AAAA' })).toThrow();
  });

  describe('cpe.aceptado y cpe.rechazado (spec 52)', () => {
    const XML = '0193f3a0-0000-7000-8000-0000000000a1';
    const comun = {
      comprobante_id: '0193f3a0-0000-7000-8000-0000000000c1',
      tipo: '03',
      serie: 'B002',
      numero: 125,
      total: '11.80',
      moneda: 'PEN',
      origen_producto: null,
      origen_id: null,
    };
    const aceptado = { ...comun, estado: 'ACEPTADO', codigo_respuesta: '0', observaciones: [], xml_archivo_id: XML, cdr_archivo_id: null };
    const rechazado = { ...comun, estado: 'RECHAZADO', codigo_respuesta: '2105', descripcion_respuesta: 'Unidad no existe', xml_archivo_id: null };

    it('aceptan su carga, con observaciones y archivos nulos', () => {
      expect(valida(EVENTOS_FE.comprobanteAceptado, aceptado)).not.toThrow();
      expect(valida(EVENTOS_FE.comprobanteAceptado, { ...aceptado, estado: 'ACEPTADO_CON_OBSERVACIONES', observaciones: ['4252 - obs'] })).not.toThrow();
      expect(valida(EVENTOS_FE.comprobanteRechazado, rechazado)).not.toThrow();
    });

    it('rechazan un estado que no les toca y los datos del adquirente', () => {
      expect(valida(EVENTOS_FE.comprobanteAceptado, { ...aceptado, estado: 'RECHAZADO' })).toThrow();
      expect(valida(EVENTOS_FE.comprobanteRechazado, { ...rechazado, estado: 'ACEPTADO' })).toThrow();
      expect(valida(EVENTOS_FE.comprobanteAceptado, { ...aceptado, adquirente_numero: '20512345678' })).toThrow();
      expect(valida(EVENTOS_FE.comprobanteRechazado, { ...rechazado, adquirente_nombre: 'CLIENTE SAC' })).toThrow();
    });
  });
  describe('cpe.envio_por_vencer (spec 56)', () => {
    const carga = {
      comprobante_id: '0193f3a0-0000-7000-8000-0000000000c1',
      tipo: '01',
      serie: 'F001',
      numero: 12,
      fecha_emision: '2026-11-25',
      vence_envio_en: '2026-11-29T04:59:59.999Z',
      intentos: 4,
      ultimo_resultado: 'ERROR_TECNICO',
    };

    it('acepta su carga con cada resultado reintentable', () => {
      for (const ultimo_resultado of ['ERROR_TECNICO', 'CREDENCIAL_INVALIDA', 'NO_ENVIADO']) {
        expect(valida(EVENTOS_FE.envioPorVencer, { ...carga, ultimo_resultado })).not.toThrow();
      }
    });

    it('rechaza un resultado final, cero intentos, una fecha sin formato y los datos del adquirente', () => {
      expect(valida(EVENTOS_FE.envioPorVencer, { ...carga, ultimo_resultado: 'ACEPTADO' })).toThrow();
      expect(valida(EVENTOS_FE.envioPorVencer, { ...carga, intentos: 0 })).toThrow();
      expect(valida(EVENTOS_FE.envioPorVencer, { ...carga, fecha_emision: '25/11/2026' })).toThrow();
      expect(valida(EVENTOS_FE.envioPorVencer, { ...carga, adquirente_numero: '20512345678' })).toThrow();
      expect(valida(EVENTOS_FE.envioPorVencer, { ...carga, adquirente_correo: 'cliente@ejemplo.pe' })).toThrow();
    });
  });

  describe('resumen diario y baja (spec 55)', () => {
    const COMPROBANTE = '0193f3a0-0000-7000-8000-0000000000c1';
    const SOLICITUD = '0193f3a0-0000-7000-8000-0000000000d1';
    const anulado = { comprobante_id: COMPROBANTE, tipo: '01', serie: 'F001', numero: 102, total: '118.00', moneda: 'PEN', estado: 'ANULADO', origen_producto: null, origen_id: null };
    const resumen = {
      resumen_id: '0193f3a0-0000-7000-8000-0000000000e1',
      emisor_id: EMISOR,
      empresa_id: EMPRESA,
      identificador: 'RC-20261209-1',
      fecha_emision: '2026-12-09',
      comprobantes: 320,
      codigo_respuesta: '0',
      descripcion_respuesta: null,
      cdr_archivo_id: null,
    };
    const bajaRechazada = {
      solicitud_id: SOLICITUD,
      comprobante_id: COMPROBANTE,
      tipo: '01',
      serie: 'F001',
      numero: 102,
      via: 'BAJA',
      identificador: 'RA-20261209-1',
      codigo_respuesta: '2105',
      descripcion_respuesta: 'Rechazo',
    };

    it('aceptan su carga', () => {
      expect(valida(EVENTOS_FE.comprobanteAnulado, anulado)).not.toThrow();
      expect(valida(EVENTOS_FE.resumenAceptado, resumen)).not.toThrow();
      expect(valida(EVENTOS_FE.resumenRechazado, { ...resumen, codigo_respuesta: '2072', descripcion_respuesta: 'Versión' })).not.toThrow();
      expect(valida(EVENTOS_FE.bajaRechazada, bajaRechazada)).not.toThrow();
      expect(valida(EVENTOS_FE.bajaRechazada, { ...bajaRechazada, via: 'RESUMEN', identificador: 'RC-20261209-2' })).not.toThrow();
      expect(valida(EVENTOS_FE.bajaSolicitada, { solicitud_id: SOLICITUD, comprobante_id: COMPROBANTE, via: 'RESUMEN', comunicacion_baja_id: null })).not.toThrow();
    });

    it('rechazan otro estado, más de 500 comprobantes y los datos del adquirente', () => {
      expect(valida(EVENTOS_FE.comprobanteAnulado, { ...anulado, estado: 'ACEPTADO' })).toThrow();
      expect(valida(EVENTOS_FE.resumenAceptado, { ...resumen, comprobantes: 501 })).toThrow();
      expect(valida(EVENTOS_FE.resumenAceptado, { ...resumen, identificador: 'RA-20261209-1' })).toThrow();
      expect(valida(EVENTOS_FE.bajaRechazada, { ...bajaRechazada, adquirente_numero: '20512345678' })).toThrow();
      expect(valida(EVENTOS_FE.bajaSolicitada, { solicitud_id: SOLICITUD, comprobante_id: COMPROBANTE, via: 'OTRA', comunicacion_baja_id: null })).toThrow();
    });
  });
});
