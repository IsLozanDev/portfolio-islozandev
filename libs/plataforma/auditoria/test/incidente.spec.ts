import { anioEnPeru, codigoIncidente } from '../src/domain/incidente/codigo-incidente.js';
import {
  DatoIncidenteInvalidoError,
  FechaConocimientoFuturaError,
  JustificacionTardiaRequeridaError,
  NotificacionAnteriorAlConocimientoError,
  NotificacionFuturaError,
  TransicionIncidenteInvalidaError,
} from '../src/domain/incidente/errores-incidente.js';
import { PLAZO_NOTIFICACION_HORAS, UMBRALES_ALERTA_HORAS } from '../src/domain/incidente/estados-incidente.js';
import { Incidente, vencimientoDe, type DatosRegistro } from '../src/domain/incidente/incidente.js';

const OPERADOR = '0193f3a0-0000-7000-8000-000000000001';
const CLIENTE = '0193f3a0-0000-7000-8000-000000000002';
const OTRO_CLIENTE = '0193f3a0-0000-7000-8000-000000000003';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const EVENTO_ROTURA = '0193f3a0-0000-7000-8000-00000000e001';
const HORA = 3_600_000;
// TR-CA-223: 10/10/2026 09:00 y 11/10/2026 15:00 de Lima (UTC-5).
const CONOCIDO = new Date('2026-10-10T14:00:00Z');
const NOTIFICADO = new Date('2026-10-11T20:00:00Z');
const masHoras = (instante: Date, horas: number) => new Date(instante.getTime() + horas * HORA);

const registro = (cambios: Partial<DatosRegistro> = {}): DatosRegistro => ({
  id: '0193f3a0-0000-7000-8000-00000000c001',
  tenantId: OPERADOR,
  codigo: 'INC-2026-0001',
  fechaConocimiento: CONOCIDO,
  descripcion: 'Acceso indebido a la base de clientes',
  tenantsAfectados: [CLIENTE, OTRO_CLIENTE, CLIENTE],
  categoriasDatos: ['IDENTIFICACION', ' CONTACTO '],
  titularesEstimados: 120,
  medidas: null,
  registradoPor: ANA,
  ahora: masHoras(CONOCIDO, 1),
  ...cambios,
});

const borrador = () =>
  Incidente.crearBorradorPorIntegridad({
    id: '0193f3a0-0000-7000-8000-00000000c002',
    tenantId: OPERADOR,
    codigo: 'INC-2026-0002',
    eventoOrigenId: EVENTO_ROTURA,
    tenantAfectadoId: CLIENTE,
    descripcion: 'Rotura de la cadena',
    ahora: CONOCIDO,
  });

describe('Incidente de seguridad de datos (spec 63)', () => {
  it('el registro manual queda ABIERTO con vence_en = conocimiento + 48 h corridas y publica aud.incidente.registrado sin texto libre', () => {
    const incidente = Incidente.registrar(registro());

    expect(incidente.datos.estado).toBe('ABIERTO');
    expect(incidente.venceEn).toEqual(masHoras(CONOCIDO, PLAZO_NOTIFICACION_HORAS));
    expect(incidente.datos.tenantsAfectados).toEqual([CLIENTE, OTRO_CLIENTE]);
    expect(incidente.datos.categoriasDatos).toEqual(['IDENTIFICACION', 'CONTACTO']);
    const [evento] = incidente.pullEvents();
    expect(evento).toMatchObject({ eventType: 'aud.incidente.registrado', aggregateType: 'incidente', aggregateVersion: 1 });
    expect(evento.payload).toEqual({
      incidente_id: incidente.id,
      codigo: 'INC-2026-0001',
      estado: 'ABIERTO',
      tenants_afectados: [CLIENTE, OTRO_CLIENTE],
      vence_en: '2026-10-12T14:00:00.000Z',
    });
    expect(JSON.stringify(evento.payload)).not.toContain('Acceso indebido');
  });

  it('rechaza una fecha de conocimiento futura, sin tenants afectados, sin descripción o con titulares negativos', () => {
    expect(() => Incidente.registrar(registro({ fechaConocimiento: masHoras(CONOCIDO, 2) }))).toThrow(FechaConocimientoFuturaError);
    expect(() => Incidente.registrar(registro({ tenantsAfectados: [] }))).toThrow(DatoIncidenteInvalidoError);
    expect(() => Incidente.registrar(registro({ descripcion: '   ' }))).toThrow(DatoIncidenteInvalidoError);
    expect(() => Incidente.registrar(registro({ titularesEstimados: -1 }))).toThrow(DatoIncidenteInvalidoError);
    expect(() => Incidente.registrar(registro({ categoriasDatos: [' '] }))).toThrow(DatoIncidenteInvalidoError);
    expect(() => Incidente.registrar(registro({ descripcion: 'x'.repeat(4001) }))).toThrow('hasta 4000');
  });

  it('TR-CA-223: conocido el 10/10/2026 09:00 y notificado el 11/10/2026 15:00 queda NOTIFICADO', () => {
    const incidente = Incidente.registrar(registro());
    incidente.registrarNotificacionAnpd(NOTIFICADO, null, NOTIFICADO);

    expect(incidente.datos.estado).toBe('NOTIFICADO');
    expect(incidente.datos.notificadoAnpdEn).toEqual(NOTIFICADO);
    expect(incidente.datos.justificacionTardia).toBeNull();
  });

  it('notificar justo en vence_en está dentro del plazo; después exige justificación y queda NOTIFICADO_FUERA_DE_PLAZO', () => {
    const enPlazo = Incidente.registrar(registro());
    enPlazo.registrarNotificacionAnpd(vencimientoDe(CONOCIDO), null, masHoras(CONOCIDO, 50));
    expect(enPlazo.datos.estado).toBe('NOTIFICADO');

    const tardio = Incidente.registrar(registro());
    const tarde = masHoras(CONOCIDO, 49);
    expect(() => tardio.registrarNotificacionAnpd(tarde, null, tarde)).toThrow(JustificacionTardiaRequeridaError);
    expect(() => tardio.registrarNotificacionAnpd(tarde, '  ', tarde)).toThrow(JustificacionTardiaRequeridaError);
    tardio.registrarNotificacionAnpd(tarde, 'El proveedor confirmó el alcance recién el día 3', tarde);
    expect(tardio.datos).toMatchObject({ estado: 'NOTIFICADO_FUERA_DE_PLAZO', justificacionTardia: 'El proveedor confirmó el alcance recién el día 3' });
  });

  it('rechaza una notificación anterior a la fecha de conocimiento o futura', () => {
    const incidente = Incidente.registrar(registro());
    expect(() => incidente.registrarNotificacionAnpd(masHoras(CONOCIDO, -1), null, NOTIFICADO)).toThrow(NotificacionAnteriorAlConocimientoError);
    expect(() => incidente.registrarNotificacionAnpd(masHoras(NOTIFICADO, 1), null, NOTIFICADO)).toThrow(NotificacionFuturaError);
  });

  it('cierra solo desde NOTIFICADO o NOTIFICADO_FUERA_DE_PLAZO; cerrado no admite medidas', () => {
    const incidente = Incidente.registrar(registro());
    expect(() => incidente.cerrar(NOTIFICADO)).toThrow(TransicionIncidenteInvalidaError);
    incidente.registrarNotificacionAnpd(NOTIFICADO, null, NOTIFICADO);
    incidente.cerrar(NOTIFICADO);
    expect(incidente.datos.estado).toBe('CERRADO');
    expect(() => incidente.registrarMedidas({ categoriasDatos: [], titularesEstimados: null, medidas: 'Rotación de claves' }, NOTIFICADO)).toThrow(
      TransicionIncidenteInvalidaError,
    );
    expect(() => incidente.registrarNotificacionAnpd(NOTIFICADO, null, NOTIFICADO)).toThrow(TransicionIncidenteInvalidaError);
  });

  it('las medidas, categorías y titulares se registran mientras esté vivo y ganan versión', () => {
    const incidente = Incidente.registrar(registro());
    const version = incidente.version;
    incidente.registrarMedidas({ categoriasDatos: ['SALUD'], titularesEstimados: 300, medidas: ' Rotación de claves ' }, NOTIFICADO);
    expect(incidente.datos).toMatchObject({ categoriasDatos: ['SALUD'], titularesEstimados: 300, medidas: 'Rotación de claves', modificadoEn: NOTIFICADO });
    expect(incidente.version).toBe(version + 1);
    incidente.registrarMedidas({ categoriasDatos: [], titularesEstimados: null, medidas: '  ' }, NOTIFICADO);
    expect(incidente.datos.medidas).toBeNull();
  });

  describe('borrador por aud.integridad.rota', () => {
    it('nace BORRADOR en versión 1, sin plazo, sin evento ni alertas', () => {
      const incidente = borrador();
      expect(incidente.version).toBe(1);
      expect(incidente.datos).toMatchObject({ estado: 'BORRADOR', origen: 'INTEGRIDAD', eventoOrigenId: EVENTO_ROTURA, fechaConocimiento: null, tenantsAfectados: [CLIENTE] });
      expect(incidente.venceEn).toBeNull();
      expect(incidente.pullEvents()).toEqual([]);
      expect(incidente.umbralesCruzados(masHoras(CONOCIDO, 100))).toEqual([]);
      expect(incidente.horasRestantes(CONOCIDO)).toBeNull();
    });

    it('confirmado pasa a ABIERTO con vence_en = conocimiento + 48 h y publica aud.incidente.registrado', () => {
      const incidente = borrador();
      incidente.confirmar({ fechaConocimiento: CONOCIDO, descripcion: 'Se alteraron filas de ventas con datos de clientes', titularesEstimados: 10 }, NOTIFICADO);

      expect(incidente.datos).toMatchObject({ estado: 'ABIERTO', descripcion: 'Se alteraron filas de ventas con datos de clientes', titularesEstimados: 10 });
      expect(incidente.venceEn).toEqual(vencimientoDe(CONOCIDO));
      expect(incidente.pullEvents().map((evento) => evento.eventType)).toEqual(['aud.incidente.registrado']);
      expect(() => incidente.confirmar({ fechaConocimiento: CONOCIDO }, NOTIFICADO)).toThrow(TransicionIncidenteInvalidaError);
    });

    it('no se confirma con fecha futura ni se notifica antes de confirmar', () => {
      const incidente = borrador();
      expect(() => incidente.confirmar({ fechaConocimiento: masHoras(NOTIFICADO, 1) }, NOTIFICADO)).toThrow(FechaConocimientoFuturaError);
      expect(() => incidente.registrarNotificacionAnpd(NOTIFICADO, null, NOTIFICADO)).toThrow(TransicionIncidenteInvalidaError);
    });

    it('descartado exige motivo, no genera alertas y no se puede confirmar ni cambiar después', () => {
      const incidente = borrador();
      expect(() => incidente.descartar('  ', NOTIFICADO)).toThrow(DatoIncidenteInvalidoError);
      incidente.descartar('La rotura fue en filas de prueba, sin datos personales', NOTIFICADO);

      expect(incidente.datos.estado).toBe('DESCARTADO');
      expect(incidente.umbralesCruzados(masHoras(CONOCIDO, 100))).toEqual([]);
      expect(() => incidente.confirmar({ fechaConocimiento: CONOCIDO }, NOTIFICADO)).toThrow(TransicionIncidenteInvalidaError);
      expect(() => incidente.registrarMedidas({ categoriasDatos: [], titularesEstimados: null, medidas: null }, NOTIFICADO)).toThrow(
        TransicionIncidenteInvalidaError,
      );
    });

    it('solo un BORRADOR se descarta', () => {
      expect(() => Incidente.registrar(registro()).descartar('motivo', NOTIFICADO)).toThrow(TransicionIncidenteInvalidaError);
    });
  });

  describe('umbrales de alerta (TR-RN-048, TR-CA-224)', () => {
    it('cruza 24, 40 y 48 h corridas desde la fecha de conocimiento', () => {
      const incidente = Incidente.registrar(registro());
      expect(UMBRALES_ALERTA_HORAS).toEqual([24, 40, 48]);
      expect(incidente.umbralesCruzados(masHoras(CONOCIDO, 23.99))).toEqual([]);
      expect(incidente.umbralesCruzados(masHoras(CONOCIDO, 24))).toEqual([24]);
      expect(incidente.umbralesCruzados(masHoras(CONOCIDO, 40))).toEqual([24, 40]);
      expect(incidente.umbralesCruzados(masHoras(CONOCIDO, 48))).toEqual([24, 40, 48]);
      expect(incidente.horasRestantes(masHoras(CONOCIDO, 40))).toBe(8);
    });

    it('cada umbral se emite una sola vez, con aud.incidente.por_vencer sin texto libre', () => {
      const incidente = Incidente.registrar(registro());
      incidente.pullEvents();
      const a40 = masHoras(CONOCIDO, 40);

      expect(incidente.emitirAlerta(40, a40)).toBe(true);
      expect(incidente.emitirAlerta(40, a40)).toBe(false);
      expect(incidente.emitirAlerta(48, a40)).toBe(false);
      expect(incidente.umbralesCruzados(a40)).toEqual([24]);
      const eventos = incidente.pullEvents();
      expect(eventos).toHaveLength(1);
      expect(eventos[0].payload).toEqual({
        incidente_id: incidente.id,
        codigo: 'INC-2026-0001',
        estado: 'ABIERTO',
        umbral_horas: 40,
        vence_en: '2026-10-12T14:00:00.000Z',
      });
      expect(incidente.datos.alertas).toEqual([{ umbralHoras: 40, emitidaEn: a40 }]);
    });

    it('un incidente notificado ya no tiene umbrales pendientes', () => {
      const incidente = Incidente.registrar(registro());
      incidente.registrarNotificacionAnpd(NOTIFICADO, null, NOTIFICADO);
      expect(incidente.umbralesCruzados(masHoras(CONOCIDO, 100))).toEqual([]);
      expect(incidente.horasRestantes(NOTIFICADO)).toBeNull();
    });
  });

  describe('código INC-AAAA-NNNN', () => {
    it('rellena el número a cuatro dígitos', () => {
      expect(codigoIncidente(2026, 7)).toBe('INC-2026-0007');
      expect(codigoIncidente(2026, 1234)).toBe('INC-2026-1234');
    });

    it('el año es el de Perú: el 31/12 a las 22:00 de Lima sigue siendo ese año', () => {
      expect(anioEnPeru(new Date('2027-01-01T03:00:00Z'))).toBe(2026);
      expect(anioEnPeru(new Date('2027-01-01T05:00:00Z'))).toBe(2027);
    });
  });

  it('reconstituir no comparte arreglos con las props de origen', () => {
    const original = Incidente.registrar(registro());
    const copia = Incidente.reconstituir(original.id, original.version, original.datos);
    copia.emitirAlerta(24, masHoras(CONOCIDO, 25));
    expect(original.datos.alertas).toEqual([]);
  });
});
