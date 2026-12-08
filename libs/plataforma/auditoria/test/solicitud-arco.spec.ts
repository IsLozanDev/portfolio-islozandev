import { CorreoTitularRequeridoError, DatoArcoInvalidoError, DocumentoIdentidadInvalidoError, RecepcionFuturaError } from '../src/domain/arco/errores-arco.js';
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
