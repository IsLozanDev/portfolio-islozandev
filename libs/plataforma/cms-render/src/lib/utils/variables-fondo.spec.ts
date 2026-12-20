import { contraste, CONTRASTE_MINIMO_AA } from './contraste';
import { variablesFondo } from './variables-fondo';

const PRIMARIO = '#a63a12';
const CLARO = '#f5e6a8';
const OSCURO = '#1e3a5f';

describe('variablesFondo (84e)', () => {
  it.each([
    [CLARO, '#000000'],
    [OSCURO, '#ffffff'],
  ])('sobre %s el texto, el texto suave y el acento son %s y pasan AA', (color, texto) => {
    expect(variablesFondo(color, PRIMARIO)).toMatchObject({
      '--seccion-fondo': color,
      '--seccion-texto': texto,
      '--seccion-texto-suave': texto,
      '--seccion-acento': texto,
    });
    expect(contraste(texto, color)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO_AA);
  });

  it('si el primario contrasta con el fondo, el botón lo conserva', () => {
    expect(variablesFondo(CLARO, PRIMARIO)).not.toHaveProperty('--seccion-boton-fondo');
  });

  it('si el primario se pierde contra el fondo, el botón se invierte', () => {
    const variables = variablesFondo(OSCURO, PRIMARIO);
    expect(variables['--seccion-boton-fondo']).toBe('#ffffff');
    expect(variables['--seccion-boton-texto']).toBe(OSCURO);
  });
});
