import { FormControl } from '@angular/forms';
import { proponerSlug, SLUGS_RESERVADOS, validadorSlug, validarSlug } from './slug';

describe('proponerSlug', () => {
  it.each([
    ['Nuestros especialistas', 'nuestros-especialistas'],
    ['Atención al cliente', 'atencion-al-cliente'],
    ['  ¿Quiénes somos?  ', 'quienes-somos'],
    ['Carta 2026 / Verano', 'carta-2026-verano'],
    ['Niños & Señoras', 'ninos-senoras'],
    ['', ''],
  ])('«%s» → %s', (titulo, esperado) => {
    expect(proponerSlug(titulo)).toBe(esperado);
  });

  it('corta en 80 caracteres sin dejar guion al final', () => {
    const slug = proponerSlug(`${'a'.repeat(79)} bcd`);
    expect(slug).toBe('a'.repeat(79));
    expect(validarSlug(slug)).toBeNull();
  });
});

describe('validarSlug (mismos casos que el dominio del 84)', () => {
  it.each(['especialistas', 'contacto', 'a', 'carta-2026', 'a'.repeat(80)])('acepta %s', (slug) => {
    expect(validarSlug(slug)).toBeNull();
  });

  it.each([
    ['con mayúsculas', 'Contacto', 'formato'],
    ['con espacios', 'nuestros especialistas', 'formato'],
    ['con guion al inicio', '-contacto', 'formato'],
    ['con guion al final', 'contacto-', 'formato'],
    ['con guion doble', 'nuestros--especialistas', 'formato'],
    ['con tilde', 'atención', 'formato'],
    ['vacío', '', 'requerido'],
    ['de 81 caracteres', 'a'.repeat(81), 'longitud'],
  ])('rechaza un slug %s', (_caso, slug, motivo) => {
    expect(validarSlug(slug)).toBe(motivo);
  });

  it.each(SLUGS_RESERVADOS)('rechaza el reservado %s', (reservado) => {
    expect(validarSlug(reservado)).toBe('reservado');
  });

  it('el validador devuelve el motivo', () => {
    expect(new FormControl('Contacto', validadorSlug).errors).toEqual({ slug: 'formato' });
    expect(new FormControl('contacto', validadorSlug).errors).toBeNull();
  });
});
