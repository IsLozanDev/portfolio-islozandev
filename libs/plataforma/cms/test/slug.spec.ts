import { SlugInvalidoError } from '../src/domain/errores.js';
import { SLUGS_RESERVADOS, Slug } from '../src/domain/slug.js';

describe('Slug', () => {
  it.each(['especialistas', 'contacto', 'a', 'carta-2026', 'a'.repeat(80)])('acepta %s', (texto) => {
    expect(Slug.crear(texto).valor).toBe(texto);
  });

  it.each([
    ['con mayúsculas', 'Contacto'],
    ['con espacios', 'nuestros especialistas'],
    ['con guion al inicio', '-contacto'],
    ['con guion al final', 'contacto-'],
    ['con guion doble', 'nuestros--especialistas'],
    ['con tilde', 'atención'],
    ['vacío', ''],
    ['de 81 caracteres', 'a'.repeat(81)],
  ])('rechaza un slug %s con SLUG_INVALIDO', (_caso, texto) => {
    expect(() => Slug.crear(texto)).toThrow(SlugInvalidoError);
  });

  it.each(SLUGS_RESERVADOS)('rechaza el reservado %s con SLUG_INVALIDO', (reservado) => {
    expect(() => Slug.crear(reservado)).toThrow(SlugInvalidoError);
  });
});
