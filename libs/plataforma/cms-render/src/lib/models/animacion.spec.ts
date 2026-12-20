import { claseDeAnimacion } from './animacion';

describe('claseDeAnimacion (spec 84c)', () => {
  it.each([
    ['hero', 'parallax', 'cms-parallax'],
    ['texto', 'aparecer', 'cms-aparecer'],
    ['mapa', 'aparecer', 'cms-aparecer'],
    ['llamada_accion', 'aparecer', 'cms-aparecer'],
    ['galeria', 'aparecer', 'cms-aparecer'],
    ['servicios', 'aparecer', 'cms-aparecer cms-inclinar'],
    ['testimonios', 'aparecer', 'cms-aparecer cms-inclinar'],
  ])('%s con %s lleva %s', (tipo, animacion, clase) => {
    expect(claseDeAnimacion(tipo, animacion)).toBe(clase);
  });

  it.each([
    ['hero', undefined],
    ['texto', 'ninguna'],
    ['texto', 'parallax'],
    ['hero', 'aparecer'],
    ['rest.carta', 'aparecer'],
  ])('%s con %s no lleva clase', (tipo, animacion) => {
    expect(claseDeAnimacion(tipo, animacion)).toBe('');
  });
});
