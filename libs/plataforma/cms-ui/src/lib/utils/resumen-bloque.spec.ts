import type { BloquePagina } from '@vitrina/plataforma/cms-render';
import { resumirBloque, tieneMovimiento } from './resumen-bloque';

const bloque = (tipo: string, contenido: Record<string, unknown>): BloquePagina => ({ id: 'b-1', tipo, contenido });

describe('resumirBloque', () => {
  it('usa el título si lo hay', () => {
    expect(resumirBloque(bloque('texto', { titulo: 'Nuestra historia', cuerpo: 'Don Lucho abrió' }))).toBe('Nuestra historia');
  });

  it('sin título, las primeras ocho palabras del texto sin Markdown', () => {
    const cuerpo = 'Don **Lucho** abrió su primer horno en una esquina de la avenida La Mar.';
    expect(resumirBloque(bloque('texto', { cuerpo }))).toBe('Don Lucho abrió su primer horno en una…');
  });

  it.each([
    ['galeria', { imagenes: [{ archivo_id: 'x', alt: 'Horno de leña' }] }, 'Horno de leña'],
    ['servicios', { items: [{ nombre: 'Salón' }] }, 'Salón'],
    ['testimonios', { items: [{ autor: 'Ana', cita: 'El mejor pollo' }] }, 'El mejor pollo'],
    ['mapa', { direccion: 'Av. La Mar 1234', latitud: 0, longitud: 0, zoom: 16 }, 'Av. La Mar 1234'],
    ['galeria', { imagenes: [] }, ''],
  ])('%s sin título usa su texto principal', (tipo, contenido, esperado) => {
    expect(resumirBloque(bloque(tipo, contenido))).toBe(esperado);
  });

  it('un tipo dinámico usa su título o queda vacío', () => {
    expect(resumirBloque(bloque('plat.sucursales', { titulo: 'Nuestros locales' }))).toBe('Nuestros locales');
    expect(resumirBloque(bloque('plat.sucursales', { mostrar_mapa: true }))).toBe('');
  });

  it('secuencia y cinta suman cuántas capas o frases tienen (spec 84c)', () => {
    expect(resumirBloque(bloque('secuencia', { titulo: 'Así se arma un cuarto de pollo', capas: [{}, {}, {}, {}] }))).toBe(
      'Así se arma un cuarto de pollo · 4 capas',
    );
    expect(resumirBloque(bloque('cinta', { frases: ['a', 'b', 'c', 'd', 'e'] }))).toBe('5 frases');
  });
});

describe('tieneMovimiento (spec 84c)', () => {
  it.each([
    ['hero', { titulo: 'X', animacion: 'parallax' }, true],
    ['texto', { cuerpo: 'X', animacion: 'aparecer' }, true],
    ['texto', { cuerpo: 'X', animacion: 'ninguna' }, false],
    ['texto', { cuerpo: 'X' }, false],
    ['galeria', { imagenes: [], disposicion: 'lateral' }, true],
    ['secuencia', { titulo: 'X', capas: [] }, true],
    ['cinta', { frases: [] }, true],
  ])('%s %j → %s', (tipo, contenido, esperado) => {
    expect(tieneMovimiento(bloque(tipo, contenido))).toBe(esperado);
  });
});
