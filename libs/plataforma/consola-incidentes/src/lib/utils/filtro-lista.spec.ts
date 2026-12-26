import { convertToParamMap } from '@angular/router';
import { estadoDeVista, filtroDesdeUrl, parametrosUrlDe, valorFiltroDe, vistaDesdeFiltro } from './filtro-lista';

describe('filtro de la lista de incidentes', () => {
  it('sin estado, o con uno desconocido, la vista es la de activos', () => {
    expect(filtroDesdeUrl(convertToParamMap({}))).toEqual({ vista: 'ACTIVOS', pagina: 1, tamano: 20 });
    expect(filtroDesdeUrl(convertToParamMap({ estado: 'OTRO', pagina: '0' })).vista).toBe('ACTIVOS');
  });

  it('lee estado, página y tamaño; la URL deja fuera los valores por defecto', () => {
    const filtro = filtroDesdeUrl(convertToParamMap({ estado: 'CERRADO', pagina: '3', tamano: '50' }));
    expect(filtro).toEqual({ vista: 'CERRADO', pagina: 3, tamano: 50 });
    expect(parametrosUrlDe(filtro)).toEqual({ estado: 'CERRADO', pagina: 3, tamano: 50 });
    expect(parametrosUrlDe({ vista: 'ACTIVOS', pagina: 1, tamano: 20 })).toEqual({ estado: null, pagina: null, tamano: null });
  });

  it('«Todos» de vit-filtros es null y no manda estado a la API', () => {
    expect(vistaDesdeFiltro(null)).toBe('TODOS');
    expect(valorFiltroDe('TODOS')).toBeNull();
    expect(estadoDeVista('TODOS')).toBeNull();
    expect(estadoDeVista('ABIERTO')).toBe('ABIERTO');
  });
});
