import type { EnlaceSitio } from '../models/marco';
import { esEnlaceExterno, hrefDeEnlace } from './enlaces-navegacion';

const enlace = (cambios: Partial<EnlaceSitio> = {}): EnlaceSitio => ({
  etiqueta: 'Carta',
  ruta: '/',
  href: '/#carta',
  ancla: 'carta',
  publicada: true,
  ...cambios,
});

describe('hrefDeEnlace (84d)', () => {
  it('a una sección de la página que se muestra, solo #ancla', () => {
    expect(hrefDeEnlace(enlace(), '/')).toBe('#carta');
  });

  it('a una sección de otra página, ruta#ancla', () => {
    expect(hrefDeEnlace(enlace(), '/locales')).toBe('/#carta');
    expect(hrefDeEnlace(enlace(), null)).toBe('/#carta');
  });

  it('a una página sin ancla, su ruta aunque sea la que se muestra', () => {
    expect(hrefDeEnlace(enlace({ ancla: null, ruta: '/locales', href: '/locales' }), '/locales')).toBe('/locales');
  });

  it('solo https:// es externo', () => {
    expect([esEnlaceExterno('https://reclamos.pe'), esEnlaceExterno('/privacidad')]).toEqual([true, false]);
  });
});
