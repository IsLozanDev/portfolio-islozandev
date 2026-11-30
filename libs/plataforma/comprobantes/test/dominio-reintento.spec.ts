import { AlertaPlazoNoCorrespondeError, ReintentoResueltoError } from '../src/domain/errores.js';
import { AGREGADO_REINTENTO_ENVIO, envioPorVencer, EVENTOS_FE } from '../src/domain/eventos-fe.js';
import { ZONA_HORARIA_EMISION } from '../src/domain/hora-lima.js';
import {
  ESPERA_HORARIA_MIN,
  esResultadoReintentable,
  esperaMinutos,
  proximoIntento,
  RESULTADOS_REINTENTABLES,
} from '../src/domain/reintento/calendario-reintentos.js';
import { ANTICIPACION_ALERTA_HORAS, inicioAlerta, venceEnvioEn } from '../src/domain/reintento/plazo-envio.js';
import { ReintentoEnvio, VERSION_INICIAL_REINTENTO } from '../src/domain/reintento/reintento-envio.js';

const COMPROBANTE = '0193f3a0-0000-7000-8000-0000000000c1';
const TENANT = '0193f3a0-0000-7000-8000-0000000000aa';
const AHORA = new Date('2026-11-25T15:00:00Z');
const MINUTO = 60_000;
const HORA = 60 * MINUTO;
/** 2026-11-28 23:59:59.999 en Lima (UTC-5). */
const VENCE = new Date('2026-11-29T04:59:59.999Z');

const despues = (instante: Date, milisegundos: number) => new Date(instante.getTime() + milisegundos);
const minutosHasta = (desde: Date, hasta: Date) => (hasta.getTime() - desde.getTime()) / MINUTO;

function nuevo(resultado: (typeof RESULTADOS_REINTENTABLES)[number] = 'ERROR_TECNICO', venceEn = VENCE, ahora = AHORA) {
  return ReintentoEnvio.iniciar({ comprobanteId: COMPROBANTE, tenantId: TENANT, resultado, venceEnvioEn: venceEn }, ahora);
}

describe('Calendario de reintentos (spec 56, TR-RF-060)', () => {
  it('ERROR_TECNICO espera 1, 5, 15 y 60 min, y después 60 min', () => {
    expect([1, 2, 3, 4, 5, 6, 20].map((intentos) => esperaMinutos('ERROR_TECNICO', intentos))).toEqual([1, 5, 15, 60, 60, 60, 60]);
  });

  it('CREDENCIAL_INVALIDA y NO_ENVIADO esperan 60 min desde el primero', () => {
    for (const resultado of ['CREDENCIAL_INVALIDA', 'NO_ENVIADO'] as const) {
      expect([1, 2, 5].map((intentos) => esperaMinutos(resultado, intentos))).toEqual([ESPERA_HORARIA_MIN, ESPERA_HORARIA_MIN, ESPERA_HORARIA_MIN]);
    }
  });

  it('el próximo intento se cuenta desde ahora', () => {
    expect(proximoIntento('ERROR_TECNICO', 3, AHORA)).toEqual(despues(AHORA, 15 * MINUTO));
  });

  it('solo los resultados no finales entran al calendario', () => {
    expect(['ERROR_TECNICO', 'CREDENCIAL_INVALIDA', 'NO_ENVIADO', 'YA_REGISTRADO', 'ACEPTADO', 'RECHAZADO', 'EN_PROCESO', 'CONSULTA_CDR'].filter(esResultadoReintentable)).toEqual([
      ...RESULTADOS_REINTENTABLES,
    ]);
  });
});

describe('Plazo de envío', () => {
  it('vence al fin del día de Lima de la emisión más el plazo', () => {
    expect(venceEnvioEn('2026-11-25', 3, ZONA_HORARIA_EMISION)).toEqual(VENCE);
  });

  it('cruza fin de mes y de año', () => {
    expect(venceEnvioEn('2026-12-30', 3, ZONA_HORARIA_EMISION)).toEqual(new Date('2027-01-03T04:59:59.999Z'));
  });

  it('cambiar el plazo cambia el vencimiento', () => {
    expect(venceEnvioEn('2026-11-25', 1, ZONA_HORARIA_EMISION)).toEqual(new Date('2026-11-27T04:59:59.999Z'));
  });

  it('respeta la zona pedida', () => {
    expect(venceEnvioEn('2026-11-25', 0, 'UTC')).toEqual(new Date('2026-11-25T23:59:59.999Z'));
  });

  it('rechaza una fecha que no es YYYY-MM-DD', () => {
    expect(() => venceEnvioEn('25/11/2026', 3, ZONA_HORARIA_EMISION)).toThrow(RangeError);
  });

  it('la alerta empieza 24 h antes del plazo', () => {
    expect(inicioAlerta(VENCE)).toEqual(despues(VENCE, -ANTICIPACION_ALERTA_HORAS * HORA));
  });
});

describe('ReintentoEnvio', () => {
  it('entra PENDIENTE con un intento y el primer reintento a 1 min', () => {
    const reintento = nuevo();
    expect(reintento.datos).toMatchObject({
      estado: 'PENDIENTE',
      intentos: 1,
      ultimoResultado: 'ERROR_TECNICO',
      vencido: false,
      alertadoEn: null,
      version: VERSION_INICIAL_REINTENTO,
    });
    expect(minutosHasta(AHORA, reintento.datos.proximoIntentoEn)).toBe(1);
  });

  it('cada fallo de ERROR_TECNICO sigue 5, 15, 60 y 60 min', () => {
    const reintento = nuevo();
    const esperas: number[] = [];
    let instante = AHORA;
    for (let fallo = 0; fallo < 4; fallo++) {
      instante = reintento.datos.proximoIntentoEn;
      reintento.registrarFallo('ERROR_TECNICO', instante);
      esperas.push(minutosHasta(instante, reintento.datos.proximoIntentoEn));
    }
    expect(esperas).toEqual([5, 15, 60, 60]);
    expect(reintento.datos.intentos).toBe(5);
    expect(reintento.datos.version).toBe(VERSION_INICIAL_REINTENTO + 4);
    expect(reintento.datos.modificadoEn).toEqual(instante);
  });

  it('credencial inválida espera una hora desde que entra', () => {
    const reintento = nuevo('CREDENCIAL_INVALIDA');
    expect(minutosHasta(AHORA, reintento.datos.proximoIntentoEn)).toBe(60);
    reintento.registrarFallo('NO_ENVIADO', despues(AHORA, HORA));
    expect(reintento.datos.ultimoResultado).toBe('NO_ENVIADO');
    expect(minutosHasta(despues(AHORA, HORA), reintento.datos.proximoIntentoEn)).toBe(60);
  });

  it('pasado el plazo sigue cada hora y avisa una sola vez que venció', () => {
    const reintento = nuevo('ERROR_TECNICO', VENCE, despues(VENCE, -2 * HORA));
    expect(reintento.registrarFallo('ERROR_TECNICO', despues(VENCE, -HORA))).toBe(false);
    expect(reintento.datos.vencido).toBe(false);
    expect(reintento.registrarFallo('ERROR_TECNICO', despues(VENCE, MINUTO))).toBe(true);
    expect(reintento.datos.vencido).toBe(true);
    expect(reintento.registrarFallo('ERROR_TECNICO', despues(VENCE, HORA))).toBe(false);
    expect(reintento.datos.vencido).toBe(true);
    expect(reintento.datos.estado).toBe('PENDIENTE');
  });

  it('entra vencido si el plazo ya pasó', () => {
    expect(nuevo('ERROR_TECNICO', VENCE, despues(VENCE, MINUTO)).datos.vencido).toBe(true);
  });

  it('la alerta sale una sola vez, a partir de 24 h del plazo', () => {
    const reintento = nuevo();
    const antes = despues(inicioAlerta(VENCE), -MINUTO);
    expect(reintento.debeAlertar(antes)).toBe(false);
    expect(() => reintento.marcarAlertado(antes)).toThrow(AlertaPlazoNoCorrespondeError);

    const enLaVentana = inicioAlerta(VENCE);
    expect(reintento.debeAlertar(enLaVentana)).toBe(true);
    reintento.marcarAlertado(enLaVentana);
    expect(reintento.datos.alertadoEn).toEqual(enLaVentana);
    expect(reintento.debeAlertar(despues(enLaVentana, HORA))).toBe(false);
    expect(() => reintento.marcarAlertado(despues(enLaVentana, HORA))).toThrow(AlertaPlazoNoCorrespondeError);
  });

  it('RESUELTO es terminal: no vuelve a PENDIENTE ni alerta', () => {
    const reintento = nuevo();
    reintento.resolver(despues(AHORA, MINUTO));
    expect(reintento.datos.estado).toBe('RESUELTO');
    expect(reintento.datos.version).toBe(VERSION_INICIAL_REINTENTO + 1);
    expect(() => reintento.registrarFallo('ERROR_TECNICO', despues(AHORA, HORA))).toThrow(ReintentoResueltoError);
    expect(() => reintento.resolver(despues(AHORA, HORA))).toThrow(ReintentoResueltoError);
    expect(reintento.debeAlertar(VENCE)).toBe(false);
    expect(reintento.datos.estado).toBe('RESUELTO');
  });

  it('reconstituir no comparte el estado con las props de origen', () => {
    const props = { ...nuevo().datos };
    const reintento = ReintentoEnvio.reconstituir(props);
    reintento.registrarFallo('ERROR_TECNICO', AHORA);
    expect(props.intentos).toBe(1);
  });
});

describe('cpe.envio_por_vencer', () => {
  it('usa el agregado del reintento con su versión', () => {
    const carga = {
      comprobante_id: COMPROBANTE,
      tipo: '01',
      serie: 'F001',
      numero: 12,
      fecha_emision: '2026-11-25',
      vence_envio_en: VENCE.toISOString(),
      intentos: 4,
      ultimo_resultado: 'ERROR_TECNICO',
    };
    expect(envioPorVencer(3, carga, AHORA)).toMatchObject({
      eventType: EVENTOS_FE.envioPorVencer,
      aggregateType: AGREGADO_REINTENTO_ENVIO,
      aggregateId: COMPROBANTE,
      aggregateVersion: 3,
      payload: carga,
      occurredAt: AHORA,
    });
  });
});
