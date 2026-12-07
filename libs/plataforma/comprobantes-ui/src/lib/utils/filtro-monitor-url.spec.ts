import { convertToParamMap, type Params } from '@angular/router';
import type { FiltroMonitor } from '../models/filtro-monitor';
import { esRangoValido, filtroMonitorDesdeUrl, filtroMonitorParaUrl, rangoPorDefecto } from './filtro-monitor-url';

/** 7 de diciembre a las 00:30 en Lima: en UTC ya es otro día. */
const AHORA = new Date('2026-12-07T05:30:00.000Z');
const SIN_FILTROS: FiltroMonitor = { desde: '2026-12-01', hasta: '2026-12-07', soloVencidos: false, pagina: 1 };

/** Lo que el router deja en la URL: los `null` no van. */
function enUrl(parametros: Params) {
  return convertToParamMap(Object.fromEntries(Object.entries(parametros).filter(([, valor]) => valor !== null)));
}

describe('filtro del monitor en la URL', () => {
  it('sin parámetros: los últimos 7 días contando hoy en Lima, sin estado ni otros filtros, página 1', () => {
    expect(filtroMonitorDesdeUrl(convertToParamMap({}), AHORA)).toEqual({ ...SIN_FILTROS, sucursalId: undefined, tipo: undefined, estado: undefined });
  });

  it('rangoPorDefecto toma el día de Lima, no el de UTC', () => {
    expect(rangoPorDefecto(new Date('2026-12-07T04:30:00.000Z'))).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' });
  });

  it('el rango por defecto queda en la URL; la página 1 y los filtros vacíos no', () => {
    expect(filtroMonitorParaUrl(SIN_FILTROS)).toEqual({
      fecha_desde: '2026-12-01',
      fecha_hasta: '2026-12-07',
      sucursal_id: null,
      tipo: null,
      estado: null,
      vencido: null,
      pagina: null,
    });
  });

  it('ida y vuelta: todos los filtros y la página sobreviven a la URL', () => {
    const filtro: FiltroMonitor = { desde: '2026-11-01', hasta: '2026-11-30', sucursalId: 's-1', tipo: '07', estado: 'RECHAZADO', soloVencidos: true, pagina: 3 };

    expect(filtroMonitorDesdeUrl(enUrl(filtroMonitorParaUrl(filtro)), AHORA)).toEqual(filtro);
  });

  it.each([
    ['en desorden', { fecha_desde: '2026-12-07', fecha_hasta: '2026-12-01' }],
    ['de más de 92 días', { fecha_desde: '2026-09-01', fecha_hasta: '2026-12-07' }],
    ['con una fecha que no existe', { fecha_desde: '2026-02-30', fecha_hasta: '2026-03-02' }],
    ['incompleto', { fecha_desde: '2026-12-01' }],
  ])('un rango %s toma los últimos 7 días', (_caso, parametros) => {
    expect(filtroMonitorDesdeUrl(convertToParamMap(parametros), AHORA)).toMatchObject({ desde: '2026-12-01', hasta: '2026-12-07' });
  });

  it('un tipo, estado o página que no existen se ignoran', () => {
    const filtro = filtroMonitorDesdeUrl(convertToParamMap({ tipo: '09', estado: 'PERDIDO', pagina: '-2', vencido: 'si' }), AHORA);

    expect(filtro).toMatchObject({ tipo: undefined, estado: undefined, pagina: 1, soloVencidos: false });
  });

  it('esRangoValido: 92 días contando ambos extremos es el máximo', () => {
    expect(esRangoValido({ desde: '2026-09-07', hasta: '2026-12-07' })).toBe(true);
    expect(esRangoValido({ desde: '2026-09-06', hasta: '2026-12-07' })).toBe(false);
    expect(esRangoValido({ desde: '2026-12-07', hasta: '2026-12-07' })).toBe(true);
  });
});
