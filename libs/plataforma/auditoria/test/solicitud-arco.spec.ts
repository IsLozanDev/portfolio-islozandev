import {
  CANCELACION_CON_ERROR,
  CANCELACION_SIN_DATOS,
  cancelacionCompleta,
  ejecucionIntentada,
  esFinal,
  RESULTADOS_FINALES,
  type EjecucionCancelacion,
  type ResultadoCancelacion,
} from '../src/domain/arco/cancelacion-arco.js';
import type { DecisionArco } from '../src/domain/arco/decision-arco.js';
import type { DerechoArco } from '../src/domain/arco/derechos-arco.js';
import {
  CorreoTitularRequeridoError,
  DatoArcoInvalidoError,
  DocumentoIdentidadInvalidoError,
  EjecucionPendienteError,
  RecepcionFuturaError,
  TransicionArcoInvalidaError,
} from '../src/domain/arco/errores-arco.js';
import { fechaEnPeru, numeroArco } from '../src/domain/arco/numero-arco.js';
import { diaHabilDeAlerta, diasRestantesEnAlerta, parametroDePlazo, PARAMETROS_PLAZO_ARCO, type PlazoArco } from '../src/domain/arco/plazo-arco.js';
import { SolicitudArco, type PedidoArco } from '../src/domain/arco/solicitud-arco.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a001';
const ARCHIVO = '0193f3a0-0000-7000-8000-00000000f001';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
// 12/10/2026 a las 10:00 de Lima.
const AHORA = new Date('2026-10-12T15:00:00Z');
const PLAZO_ACCESO: PlazoArco = { diasHabiles: 20, venceEn: '2026-11-07', alerta50En: '2026-10-24', alerta80En: '2026-11-02' };

const pedido = (cambios: Partial<PedidoArco> = {}): PedidoArco => ({
  id: SOLICITUD,
  derecho: 'ACCESO',
  descripcion: '  Quiero saber qué datos míos guardan  ',
  canal: 'CORREO',
  recibidaEn: '2026-10-12',
  titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: ' Juana Quispe ', correo: ' juana@correo.pe ' },
  documentoArchivoId: ARCHIVO,
  ...cambios,
});

const registrar = (cambios: Partial<PedidoArco> = {}, plazo: PlazoArco = PLAZO_ACCESO) =>
  SolicitudArco.registrar({ pedido: pedido(cambios), tenantId: TENANT, numero: 'ARCO-2026-00012', personaTitularId: null, registradaPor: ANA }, plazo, AHORA);

describe('solicitud ARCO (spec 64)', () => {
  it('los umbrales de 50 % y 80 % caen en los días 10 y 16 de un ACCESO y en los 5 y 8 de una RECTIFICACION', () => {
    expect([diaHabilDeAlerta(20, 50), diaHabilDeAlerta(20, 80)]).toEqual([10, 16]);
    expect([diaHabilDeAlerta(10, 50), diaHabilDeAlerta(10, 80)]).toEqual([5, 8]);
    expect(diasRestantesEnAlerta(10, 80)).toBe(2);
    expect(diaHabilDeAlerta(7, 50)).toBe(4);
  });

  it('ACCESO lee plat.arco.dias_acceso; los demás derechos, plat.arco.dias_otros', () => {
    expect(parametroDePlazo('ACCESO')).toBe(PARAMETROS_PLAZO_ARCO.acceso);
    expect(['RECTIFICACION', 'CANCELACION', 'OPOSICION'].map((derecho) => parametroDePlazo(derecho as never))).toEqual(Array(3).fill(PARAMETROS_PLAZO_ARCO.otros));
  });

  it('el número es ARCO-AAAA-NNNNN y la fecha sale en hora de Perú', () => {
    expect(numeroArco(2026, 12)).toBe('ARCO-2026-00012');
    expect(numeroArco(2027, 12345)).toBe('ARCO-2027-12345');
    expect(fechaEnPeru(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
  });

  it('TR-CA-217: queda REGISTRADA con los textos limpios, el plazo copiado y publica arco.solicitado sin datos del titular', () => {
    const solicitud = registrar();

    expect(solicitud.version).toBe(1);
    expect(solicitud.datos).toMatchObject({
      estado: 'REGISTRADA',
      numero: 'ARCO-2026-00012',
      descripcion: 'Quiero saber qué datos míos guardan',
      titular: { nombre: 'Juana Quispe', correo: 'juana@correo.pe' },
      plazo: PLAZO_ACCESO,
      registradaPor: ANA,
    });
    const [evento] = solicitud.pullEvents();
    expect(evento).toMatchObject({ eventType: 'arco.solicitado', aggregateType: 'solicitud_arco', aggregateId: SOLICITUD, aggregateVersion: 1 });
    expect(evento.payload).toEqual({ solicitud_id: SOLICITUD, numero: 'ARCO-2026-00012', derecho: 'ACCESO', vence_en: '2026-11-07' });
  });

  it('una fecha de recepción futura en hora de Perú se rechaza; la de hoy pasa', () => {
    expect(() => registrar({ recibidaEn: '2026-10-13' })).toThrow(RecepcionFuturaError);
    expect(registrar({ recibidaEn: '2026-10-12' }).datos.recibidaEn).toBe('2026-10-12');
  });

  it('el canal CORREO exige el correo del titular; PRESENCIAL lo admite vacío', () => {
    const sinCorreo = { titular: { ...pedido().titular, correo: '  ' } };
    expect(() => registrar({ ...sinCorreo, canal: 'CORREO' })).toThrow(CorreoTitularRequeridoError);
    expect(registrar({ ...sinCorreo, canal: 'PRESENCIAL' }).datos.titular.correo).toBeNull();
  });

  it('sin documento de identidad no se registra (TR-CA-218)', () => {
    const error = (() => {
      try {
        registrar({ documentoArchivoId: null });
      } catch (capturado) {
        return capturado;
      }
    })();
    expect(error).toBeInstanceOf(DocumentoIdentidadInvalidoError);
    expect(error).toMatchObject({ motivo: 'FALTANTE', code: 'DOCUMENTO_IDENTIDAD_INVALIDO' });
  });

  it('la descripción va de 10 a 2000 caracteres y el nombre del titular es obligatorio', () => {
    expect(() => registrar({ descripcion: ' corta ' })).toThrow(DatoArcoInvalidoError);
    expect(() => registrar({ descripcion: 'x'.repeat(2001) })).toThrow(DatoArcoInvalidoError);
    expect(() => registrar({ titular: { ...pedido().titular, nombre: ' ' } })).toThrow(DatoArcoInvalidoError);
  });

  it('coincide con el mismo pedido ya validado y no con otro', () => {
    const solicitud = registrar();
    expect(solicitud.coincideCon(SolicitudArco.validar(pedido(), AHORA))).toBe(true);
    expect(solicitud.coincideCon(SolicitudArco.validar(pedido({ derecho: 'OPOSICION' }), AHORA))).toBe(false);
  });

  it('cada umbral sale una vez desde su fecha, con los días hábiles que quedan (TR-CA-220)', () => {
    const plazoRectificacion: PlazoArco = { diasHabiles: 10, venceEn: '2026-10-24', alerta50En: '2026-10-17', alerta80En: '2026-10-22' };
    const solicitud = registrar({ derecho: 'RECTIFICACION' }, plazoRectificacion);
    solicitud.pullEvents();

    expect(solicitud.umbralesPendientes('2026-10-16')).toEqual([]);
    expect(solicitud.umbralesPendientes('2026-10-22')).toEqual([50, 80]);
    expect(solicitud.emitirAlerta(80, new Date('2026-10-22T12:00:00Z'))).toBe(true);
    expect(solicitud.emitirAlerta(80, new Date('2026-10-22T13:00:00Z'))).toBe(false);
    expect(solicitud.umbralesPendientes('2026-10-22')).toEqual([50]);
    const [evento] = solicitud.pullEvents();
    expect(evento).toMatchObject({ eventType: 'aud.arco.por_vencer', aggregateVersion: 2 });
    expect(evento.payload).toEqual({ solicitud_id: SOLICITUD, numero: 'ARCO-2026-00012', umbral: 80, dias_restantes: 2, vence_en: '2026-10-24' });
  });

  it('una solicitud fuera de los estados abiertos no alerta', () => {
    const cerrada = SolicitudArco.reconstituir(SOLICITUD, 3, { ...registrar().datos, estado: 'CERRADA' });
    expect(cerrada.estaAbierta).toBe(false);
    expect(cerrada.umbralesPendientes('2027-01-01')).toEqual([]);
    expect(cerrada.emitirAlerta(50, new Date('2027-01-01T12:00:00Z'))).toBe(false);
  });
});

describe('cancelación ARCO (spec 68)', () => {
  const FUNDAMENTO = 'El titular acreditó su identidad y no hay obligación que impida cancelar';
  const DESPUES = new Date('2026-10-13T15:00:00Z');

  const decidida = (derecho: DerechoArco, decision: DecisionArco = 'PROCEDE') => {
    const solicitud = registrar({ derecho });
    solicitud.iniciarAtencion(AHORA);
    solicitud.decidir(decision, FUNDAMENTO, ANA, AHORA);
    solicitud.pullEvents();
    return solicitud;
  };

  const ejecucion = (resultado: ResultadoCancelacion): EjecucionCancelacion => ({ solicitudId: SOLICITUD, ejecutor: 'PER', resultado, detalle: null, ejecutadoEn: null, intentos: 1 });

  it.each(['PROCEDE', 'PROCEDE_PARCIAL'] as const)('una CANCELACION decidida %s EN_EJECUCION se puede ejecutar', (decision) => {
    expect(decidida('CANCELACION', decision).puedeEjecutarCancelacion()).toBe(true);
  });

  it('otro derecho, una IMPROCEDENTE o una ya ejecutada no se ejecutan como cancelación (409)', () => {
    const improcedente = decidida('CANCELACION', 'IMPROCEDENTE');
    const rectificacion = decidida('RECTIFICACION');
    const ejecutada = decidida('CANCELACION');
    ejecutada.intentarCancelacion(true, DESPUES);
    ejecutada.completarCancelacion(DESPUES);

    for (const solicitud of [improcedente, rectificacion, ejecutada]) {
      expect(solicitud.puedeEjecutarCancelacion()).toBe(false);
      expect(() => solicitud.intentarCancelacion(true, DESPUES)).toThrow(TransicionArcoInvalidaError);
      expect(() => solicitud.completarCancelacion(DESPUES)).toThrow(TransicionArcoInvalidaError);
    }
  });

  it('el primer intento publica persona.cancelacion_aprobada solo con ids; el reintento solo sube la versión', () => {
    const solicitud = decidida('CANCELACION');
    const version = solicitud.version;

    solicitud.intentarCancelacion(true, DESPUES);
    solicitud.intentarCancelacion(false, DESPUES);

    const eventos = solicitud.pullEvents();
    expect(eventos.map((evento) => evento.eventType)).toEqual(['persona.cancelacion_aprobada']);
    expect(eventos[0].payload).toEqual({ solicitud_id: SOLICITUD, numero: 'ARCO-2026-00012', persona_titular_id: null });
    expect([solicitud.version, solicitud.datos.estado, solicitud.datos.atencion.ejecutadaEn]).toEqual([version + 2, 'EN_EJECUCION', null]);
  });

  it('completar la cancelación pone ejecutada_en y la deja respondible', () => {
    const solicitud = decidida('CANCELACION');
    expect(() => solicitud.exigirRespondible()).toThrow(EjecucionPendienteError);

    solicitud.intentarCancelacion(true, DESPUES);
    solicitud.completarCancelacion(DESPUES);

    expect(solicitud.datos.atencion.ejecutadaEn).toEqual(DESPUES);
    expect(solicitud.exigirRespondible().decision).toBe('PROCEDE');
  });

  it('la marca manual de ejecución se rechaza en una CANCELACION y sigue valiendo en RECTIFICACION', () => {
    expect(() => decidida('CANCELACION').marcarEjecutada(DESPUES)).toThrow(TransicionArcoInvalidaError);
    const rectificacion = decidida('RECTIFICACION');
    rectificacion.marcarEjecutada(DESPUES);
    expect(rectificacion.datos.atencion.ejecutadaEn).toEqual(DESPUES);
  });

  it('la cancelación está completa cuando todos los ejecutores dieron un resultado final', () => {
    expect(RESULTADOS_FINALES).toEqual(['ANONIMIZADO', 'BLOQUEADO_LEGAL', 'SIN_DATOS']);
    expect(cancelacionCompleta(RESULTADOS_FINALES.map(ejecucion))).toBe(true);
    expect(cancelacionCompleta([ejecucion('ANONIMIZADO'), ejecucion('ERROR')])).toBe(false);
    expect(cancelacionCompleta([ejecucion('PENDIENTE')])).toBe(false);
    expect([esFinal(ejecucion('ERROR')), esFinal(ejecucion('SIN_DATOS'))]).toEqual([false, true]);
  });

  it('cada intento suma uno a los intentos; el fallido no guarda detalle ni fecha', () => {
    const identidad = { solicitudId: SOLICITUD, ejecutor: 'NOT' };
    const fallido = ejecucionIntentada(identidad, undefined, CANCELACION_CON_ERROR, AHORA);
    const reintento = ejecucionIntentada(identidad, fallido, { resultado: 'ANONIMIZADO', detalle: { mensajes: 2 } }, DESPUES);

    expect(fallido).toEqual({ ...identidad, resultado: 'ERROR', detalle: null, ejecutadoEn: null, intentos: 1 });
    expect(reintento).toEqual({ ...identidad, resultado: 'ANONIMIZADO', detalle: { mensajes: 2 }, ejecutadoEn: DESPUES, intentos: 2 });
    expect(ejecucionIntentada(identidad, undefined, CANCELACION_SIN_DATOS, AHORA)).toMatchObject({ resultado: 'SIN_DATOS', detalle: null, intentos: 1 });
  });
});
