import { ComunicacionBaja } from '../src/domain/baja/comunicacion-baja.js';
import { exigirDentroDelPlazo, SolicitudBaja, viaDeBaja, type EntradaSolicitudBaja } from '../src/domain/baja/solicitud-baja.js';
import { identificadorEnvioAsincrono, type DatosNuevoEnvioAsincrono } from '../src/domain/envio-asincrono.js';
import {
  AnulacionInvalidaError,
  ComprobanteConNotasError,
  ComprobanteNoAceptadoParaBajaError,
  FirmaResumenNoCorrespondeError,
  MotivoBajaInvalidoError,
  PlazoBajaVencidoError,
  TransicionEnvioAsincronoInvalidaError,
  TransicionSolicitudBajaInvalidaError,
} from '../src/domain/errores.js';
import { EVENTOS_FE } from '../src/domain/eventos-fe.js';
import { fechaEnLima, yaPasoLaHora } from '../src/domain/resumen/hora-resumen.js';
import type { CandidatoResumen } from '../src/domain/resumen/item-resumen.js';
import { agruparEnLotes, MAXIMO_ITEMS_POR_RESUMEN, ResumenDiario } from '../src/domain/resumen/resumen-diario.js';
import { comprobante, FECHA, nota, respondido } from './support/comprobante-de-prueba.js';

const AHORA = new Date('2026-11-25T15:00:00Z');
const HOY = '2026-11-25';
const PLAZO_DIAS = 7;

const datosEnvio = (cambios: Partial<DatosNuevoEnvioAsincrono> = {}): DatosNuevoEnvioAsincrono => ({
  id: 'r1',
  tenantId: 't',
  empresaId: 'e',
  emisorId: 'em',
  fechaEmision: FECHA,
  fechaGeneracion: HOY,
  correlativo: 1,
  ...cambios,
});

const entradaBaja = (cambios: Partial<EntradaSolicitudBaja> = {}): EntradaSolicitudBaja => ({
  id: 'sb1',
  comprobante: respondido(comprobante()),
  motivo: 'RUC del adquirente errado',
  plazoDias: PLAZO_DIAS,
  hoy: HOY,
  tieneNotasVivas: false,
  comunicacionBajaId: 'ra1',
  solicitadoPor: 'u1',
  ahora: AHORA,
  ...cambios,
});

const candidatos = (cantidad: number, fechaEmision = FECHA): CandidatoResumen[] =>
  Array.from({ length: cantidad }, (_, indice) => ({ comprobanteId: `c${indice}`, accion: 'ADICIONAR' as const, fechaEmision }));

const tiposDe = (eventos: { eventType: string }[]) => eventos.map((evento) => evento.eventType);

describe('Resumen diario y baja: dominio (spec 55, TR-RF-057 y 058)', () => {
  describe('Baja', () => {
    it('TR-CA-149: fuera de plat.fe.plazo_baja_dias → 422 que sugiere la nota de crédito tipo 01', () => {
      const intento = () => SolicitudBaja.solicitar(entradaBaja({ hoy: '2026-12-02' }));
      expect(intento).toThrow(PlazoBajaVencidoError);
      expect(intento).toThrow('El plazo para dar de baja venció. Emita una nota de crédito tipo 01');
      expect(() => exigirDentroDelPlazo(FECHA, PLAZO_DIAS, '2026-12-01')).not.toThrow();
    });

    it('la baja de una factura con una NC viva → ComprobanteConNotasError (TR-RN-022)', () => {
      expect(() => SolicitudBaja.solicitar(entradaBaja({ tieneNotasVivas: true }))).toThrow(ComprobanteConNotasError);
    });

    it('la baja de un comprobante RECHAZADO o pendiente → 409 COMPROBANTE_NO_ACEPTADO', () => {
      const rechazado = () => SolicitudBaja.solicitar(entradaBaja({ comprobante: respondido(comprobante(), 'RECHAZADO') }));
      expect(rechazado).toThrow(ComprobanteNoAceptadoParaBajaError);
      expect(() => SolicitudBaja.solicitar(entradaBaja({ comprobante: comprobante() }))).toThrow('PENDIENTE_ENVIO');
    });

    it('el motivo va de 5 a 100 caracteres', () => {
      expect(() => SolicitudBaja.solicitar(entradaBaja({ motivo: 'mal' }))).toThrow(MotivoBajaInvalidoError);
      expect(() => SolicitudBaja.solicitar(entradaBaja({ motivo: 'x'.repeat(101) }))).toThrow(MotivoBajaInvalidoError);
    });

    it('una factura va por comunicación de baja y levanta fe.baja.solicitada con la comunicación', () => {
      const solicitud = SolicitudBaja.solicitar(entradaBaja());
      expect(solicitud.datos).toMatchObject({ via: 'BAJA', estado: 'SOLICITADA', comunicacionBajaId: 'ra1', resumenId: null, version: 1 });
      const [evento] = solicitud.extraerEventos();
      expect(evento).toMatchObject({
        eventType: EVENTOS_FE.bajaSolicitada,
        payload: { solicitud_id: 'sb1', via: 'BAJA', comunicacion_baja_id: 'ra1' },
      });
    });

    it('una boleta va por el resumen: sin comunicación hasta que entra a un resumen', () => {
      const boleta = respondido(comprobante({ tipo: 'BOLETA', serie: 'B001' }));
      const solicitud = SolicitudBaja.solicitar(entradaBaja({ comprobante: boleta }));
      expect(solicitud.datos).toMatchObject({ via: 'RESUMEN', comunicacionBajaId: null });
      solicitud.incluirEnResumen('r1');
      expect(() => solicitud.incluirEnResumen('r2')).toThrow(TransicionSolicitudBajaInvalidaError);
      expect([viaDeBaja('F001'), viaDeBaja('B001')]).toEqual(['BAJA', 'RESUMEN']);
    });

    it('SUNAT rechaza la baja: la solicitud queda RECHAZADA y levanta fe.baja.rechazada sin datos del adquirente', () => {
      const factura = respondido(comprobante());
      const solicitud = SolicitudBaja.solicitar(entradaBaja({ comprobante: factura }));
      solicitud.extraerEventos();
      solicitud.marcarEnviada();
      solicitud.rechazar({ comprobante: factura, identificador: 'RA-20261125-1', codigo: '2324', descripcion: 'No procede' }, AHORA);
      expect(solicitud.datos.estado).toBe('RECHAZADA');
      const [evento] = solicitud.extraerEventos();
      expect(evento.eventType).toBe(EVENTOS_FE.bajaRechazada);
      expect(evento.payload).toEqual({
        solicitud_id: 'sb1',
        comprobante_id: factura.id,
        tipo: '01',
        serie: 'F001',
        numero: 100,
        via: 'BAJA',
        identificador: 'RA-20261125-1',
        codigo_respuesta: '2324',
        descripcion_respuesta: 'No procede',
      });
      expect(() => solicitud.aceptar()).toThrow(TransicionSolicitudBajaInvalidaError);
    });
  });

  describe('Comprobante.anular', () => {
    it('desde ACEPTADO pasa a ANULADO, sube la versión y levanta cpe.anulado', () => {
      const factura = respondido(comprobante());
      const version = factura.datos.version;
      factura.anular(AHORA);
      expect([factura.datos.estado, factura.datos.version]).toEqual(['ANULADO', version + 1]);
      const [evento] = factura.extraerEventos();
      expect(evento).toMatchObject({ eventType: EVENTOS_FE.comprobanteAnulado, payload: { estado: 'ANULADO', serie: 'F001' } });
      expect(() => factura.anular(AHORA)).toThrow(AnulacionInvalidaError);
    });

    it('desde PENDIENTE_ENVIO o RECHAZADO → error', () => {
      expect(() => comprobante().anular(AHORA)).toThrow(AnulacionInvalidaError);
      expect(() => respondido(comprobante(), 'RECHAZADO').anular(AHORA)).toThrow(AnulacionInvalidaError);
    });
  });

  describe('Firma del resumen', () => {
    it('se anota una vez en un comprobante RESUMEN pendiente', () => {
      const boleta = comprobante({ tipo: 'BOLETA', serie: 'B001', modoEnvio: 'RESUMEN' });
      boleta.anotarFirmaResumen({ hash: 'h', xmlArchivoId: 'x' }, AHORA);
      expect(boleta.datos.firmaResumen).toEqual({ hash: 'h', xmlArchivoId: 'x' });
      expect(() => boleta.anotarFirmaResumen({ hash: 'h', xmlArchivoId: 'x' }, AHORA)).toThrow(FirmaResumenNoCorrespondeError);
      expect(() => comprobante().anotarFirmaResumen({ hash: 'h', xmlArchivoId: null }, AHORA)).toThrow(FirmaResumenNoCorrespondeError);
    });
  });

  describe('Hora y lotes del resumen', () => {
    it('la hora aún no llega → no se genera; a la hora o después, sí (hora de Lima)', () => {
      expect(yaPasoLaHora('23:00', new Date('2026-11-26T03:59:00Z'))).toBe(false);
      expect(yaPasoLaHora('23:00', new Date('2026-11-26T04:00:00Z'))).toBe(true);
      expect(yaPasoLaHora('09:30', new Date('2026-11-25T14:31:00Z'))).toBe(true);
      expect(yaPasoLaHora('mal', new Date('2026-11-26T03:59:00Z'))).toBe(false);
      expect(fechaEnLima(new Date('2026-11-26T03:59:00Z'))).toBe('2026-11-25');
    });

    it('501 candidatos de una fecha → dos resúmenes; fechas distintas, resúmenes distintos', () => {
      const lotes = agruparEnLotes(candidatos(MAXIMO_ITEMS_POR_RESUMEN + 1));
      expect(lotes.map((lote) => lote.items.length)).toEqual([500, 1]);
      const porFecha = agruparEnLotes([...candidatos(2, '2026-11-24'), ...candidatos(1, '2026-11-23')]);
      expect(porFecha.map((lote) => [lote.fechaEmision, lote.items.length])).toEqual([
        ['2026-11-23', 1],
        ['2026-11-24', 2],
      ]);
      expect(agruparEnLotes([])).toEqual([]);
    });
  });

  describe('Ciclo del envío asíncrono', () => {
    it('identificador RC-AAAAMMDD-n y ciclo PENDIENTE → ENVIADO → ACEPTADO con fe.resumen.aceptado', () => {
      const resumen = ResumenDiario.crear(datosEnvio({ correlativo: 2 }), [{ comprobanteId: 'c1', accion: 'ADICIONAR' }], AHORA);
      expect(resumen.datos).toMatchObject({ identificador: 'RC-20261125-2', estado: 'PENDIENTE', version: 1 });
      resumen.registrarEnvio('202600000001', 'xml-rc', AHORA);
      expect(() => resumen.registrarEnvio('otro', null, AHORA)).toThrow(TransicionEnvioAsincronoInvalidaError);
      resumen.registrarRespuesta({ aceptado: true, codigo: '0', descripcion: 'Aceptado', cdrArchivoId: 'cdr' }, AHORA);
      expect(resumen.datos).toMatchObject({ estado: 'ACEPTADO', ticket: '202600000001', cdrArchivoId: 'cdr', version: 3 });
      const [evento] = resumen.extraerEventos();
      expect(evento).toMatchObject({ eventType: EVENTOS_FE.resumenAceptado, payload: { identificador: 'RC-20261125-2', comprobantes: 1 } });
    });

    it('un rechazo directo de sendSummary pasa de PENDIENTE a RECHAZADO; una aceptación sin ticket, no', () => {
      const resumen = ResumenDiario.crear(datosEnvio(), [{ comprobanteId: 'c1', accion: 'ADICIONAR' }], AHORA);
      expect(() => resumen.registrarRespuesta({ aceptado: true, codigo: '0', descripcion: null, cdrArchivoId: null }, AHORA)).toThrow(
        TransicionEnvioAsincronoInvalidaError,
      );
      resumen.registrarRespuesta({ aceptado: false, codigo: 'NO_SOPORTADO', descripcion: null, cdrArchivoId: null }, AHORA);
      expect(resumen.datos.estado).toBe('RECHAZADO');
      expect(tiposDe(resumen.extraerEventos())).toEqual([EVENTOS_FE.resumenRechazado]);
    });

    it('un resumen lleva de 1 a 500 ítems', () => {
      expect(() => ResumenDiario.crear(datosEnvio(), [], AHORA)).toThrow(RangeError);
      const demasiados = candidatos(MAXIMO_ITEMS_POR_RESUMEN + 1).map(({ comprobanteId, accion }) => ({ comprobanteId, accion }));
      expect(() => ResumenDiario.crear(datosEnvio(), demasiados, AHORA)).toThrow(RangeError);
    });

    it('la comunicación de baja usa RA y el mismo ciclo', () => {
      const baja = ComunicacionBaja.crear(datosEnvio({ id: 'ra1' }), AHORA);
      expect(baja.datos.identificador).toBe('RA-20261125-1');
      baja.registrarEnvio('t1', null, AHORA);
      baja.registrarRespuesta({ aceptado: false, codigo: '2324', descripcion: 'x'.repeat(600), cdrArchivoId: null }, AHORA);
      expect(baja.datos.descripcionRespuesta).toHaveLength(500);
      expect(identificadorEnvioAsincrono('RA', '2026-01-02', 15)).toBe('RA-20260102-15');
    });

    it('las notas de boleta se informan como cualquier comprobante del resumen', () => {
      const boleta = respondido(comprobante({ tipo: 'BOLETA', serie: 'B001', modoEnvio: 'RESUMEN' }));
      const notaDeBoleta = nota({ serie: 'B001' }, boleta);
      expect([notaDeBoleta.datos.modoEnvio, viaDeBaja(notaDeBoleta.datos.serie)]).toEqual(['RESUMEN', 'RESUMEN']);
    });
  });
});
