import {
  ComprobanteNoReenviableError,
  ComprobanteRechazadoNoReenviableError,
  FiltroMonitorInvalidoError,
  RangoMonitorInvalidoError,
} from '../src/domain/errores.js';
import {
  MAXIMO_DIAS_RANGO,
  TAMANO_PAGINA_DEFECTO,
  TAMANO_PAGINA_MAXIMO,
  validarFiltroMonitor,
  validarPaginacionMonitor,
  type FiltroMonitor,
} from '../src/domain/monitor/filtro-monitor.js';
import { verificarReenviable } from '../src/domain/monitor/reenvio.js';

const SEMANA: FiltroMonitor = { fechaDesde: '2026-11-24', fechaHasta: '2026-11-30' };

describe('Filtro del monitor (spec 57, TR-RF-063)', () => {
  it('acepta un rango de un día y uno de 92 días con tipo, estado, sucursal y vencido', () => {
    const completo: FiltroMonitor = {
      fechaDesde: '2026-09-01',
      fechaHasta: '2026-12-01',
      sucursalId: '0193f3a0-0000-7000-8000-000000000005',
      tipo: '01',
      estado: 'RECHAZADO',
      vencido: true,
    };

    expect(validarFiltroMonitor({ fechaDesde: '2026-11-30', fechaHasta: '2026-11-30' })).toEqual({ fechaDesde: '2026-11-30', fechaHasta: '2026-11-30' });
    expect(validarFiltroMonitor(completo)).toBe(completo);
  });

  it.each([
    ['sin fechas', { fechaDesde: '', fechaHasta: '' }],
    ['sin fecha_hasta', { fechaDesde: '2026-11-01', fechaHasta: '' }],
    ['en desorden', { fechaDesde: '2026-11-30', fechaHasta: '2026-11-01' }],
    [`de más de ${MAXIMO_DIAS_RANGO} días`, { fechaDesde: '2026-09-01', fechaHasta: '2026-12-02' }],
    ['con una fecha que no existe', { fechaDesde: '2026-02-30', fechaHasta: '2026-03-02' }],
    ['con otro formato', { fechaDesde: '01/11/2026', fechaHasta: '2026-11-30' }],
  ])('un rango %s es RANGO_INVALIDO (422)', (_caso, rango) => {
    expect(() => validarFiltroMonitor(rango)).toThrow(RangoMonitorInvalidoError);
    expect(() => validarFiltroMonitor(rango)).toThrow(`de hasta ${MAXIMO_DIAS_RANGO} días`);
  });

  it('un tipo o un estado que no existen son SOLICITUD_INVALIDA', () => {
    expect(() => validarFiltroMonitor({ ...SEMANA, tipo: '09' as never })).toThrow(FiltroMonitorInvalidoError);
    expect(() => validarFiltroMonitor({ ...SEMANA, estado: 'BORRADOR' as never })).toThrow(FiltroMonitorInvalidoError);
  });

  it(`la página va de 1 en adelante y el tamaño hasta ${TAMANO_PAGINA_MAXIMO}; por defecto, la primera de ${TAMANO_PAGINA_DEFECTO}`, () => {
    expect(validarPaginacionMonitor({})).toEqual({ pagina: 1, tamano: TAMANO_PAGINA_DEFECTO });
    expect(validarPaginacionMonitor({ pagina: 3, tamano: TAMANO_PAGINA_MAXIMO })).toEqual({ pagina: 3, tamano: TAMANO_PAGINA_MAXIMO });
    for (const invalida of [{ pagina: 0 }, { pagina: 1.5 }, { tamano: 0 }, { tamano: TAMANO_PAGINA_MAXIMO + 1 }]) {
      expect(() => validarPaginacionMonitor(invalida)).toThrow(FiltroMonitorInvalidoError);
    }
  });
});

describe('Reenvío manual (spec 57)', () => {
  it('procede en PENDIENTE_ENVIO individual, también si ya pasó el plazo', () => {
    expect(() => verificarReenviable({ estado: 'PENDIENTE_ENVIO', modoEnvio: 'INDIVIDUAL' })).not.toThrow();
  });

  it('TR-CA-160: un RECHAZADO responde «Un comprobante rechazado no se reenvía; emita uno nuevo corregido»', () => {
    const reenviar = () => verificarReenviable({ estado: 'RECHAZADO', modoEnvio: 'INDIVIDUAL' });

    expect(reenviar).toThrow(ComprobanteRechazadoNoReenviableError);
    expect(reenviar).toThrow('Un comprobante rechazado no se reenvía; emita uno nuevo corregido');
  });

  it('un PENDIENTE_ENVIO del resumen diario o un comprobante en otro estado es COMPROBANTE_NO_REENVIABLE', () => {
    expect(() => verificarReenviable({ estado: 'PENDIENTE_ENVIO', modoEnvio: 'RESUMEN' })).toThrow(ComprobanteNoReenviableError);
    for (const estado of ['ENVIADO', 'ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'ANULADO']) {
      expect(() => verificarReenviable({ estado, modoEnvio: 'INDIVIDUAL' })).toThrow(ComprobanteNoReenviableError);
    }
    expect(new ComprobanteNoReenviableError('ACEPTADO', 'INDIVIDUAL').code).toBe('COMPROBANTE_NO_REENVIABLE');
    expect(new ComprobanteRechazadoNoReenviableError().code).toBe('COMPROBANTE_RECHAZADO_NO_REENVIABLE');
  });
});
