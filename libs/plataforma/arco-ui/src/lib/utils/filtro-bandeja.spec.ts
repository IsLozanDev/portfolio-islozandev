import { convertToParamMap } from '@angular/router';
import { consultaDe, filtroDesdeUrl, parametrosUrlDe } from './filtro-bandeja';

describe('filtro de la bandeja ARCO (spec 67)', () => {
  it('sin parámetros: abiertas, primera página, sin derecho ni vencidas', () => {
    const filtro = filtroDesdeUrl(convertToParamMap({}));
    expect(filtro).toEqual({ vista: 'ABIERTAS', derecho: null, soloVencidas: false, pagina: 1, tamano: 20 });
    expect(consultaDe(filtro)).toEqual({ estado: undefined, derecho: undefined, soloAbiertas: true, soloVencidas: false, pagina: 1, tamano: 20 });
    expect(parametrosUrlDe(filtro)).toEqual({ estado: null, derecho: null, vencidas: null, pagina: null, tamano: null });
  });

  it('con estado, derecho y vencidas en la URL pide ese estado sin abiertas; valores desconocidos se ignoran', () => {
    const filtro = filtroDesdeUrl(convertToParamMap({ estado: 'RESPONDIDA', derecho: 'OPOSICION', vencidas: 'true', pagina: '3' }));
    expect(consultaDe(filtro)).toEqual({ estado: 'RESPONDIDA', derecho: 'OPOSICION', soloAbiertas: false, soloVencidas: true, pagina: 3, tamano: 20 });
    expect(filtroDesdeUrl(convertToParamMap({ estado: 'OTRO', derecho: 'OTRO', pagina: '-1' }))).toMatchObject({ vista: 'ABIERTAS', derecho: null, pagina: 1 });
    expect(consultaDe(filtroDesdeUrl(convertToParamMap({ estado: 'TODAS' })))).toMatchObject({ estado: undefined, soloAbiertas: false });
  });
});
