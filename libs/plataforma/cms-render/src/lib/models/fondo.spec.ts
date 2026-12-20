import { claseDeFondo, esFondoPropio, fondoDeBloque, fondoDelTipo } from './fondo';

describe('fondo de sección (84e)', () => {
  it.each([
    ['hero', 'suave'],
    ['cinta', 'primario'],
    ['llamada_accion', 'secundario'],
    ['texto', 'ninguno'],
    ['plat.sucursales', 'ninguno'],
  ])('el fondo del tipo %s es %s', (tipo, fondo) => {
    expect(fondoDelTipo(tipo)).toBe(fondo);
  });

  it('el fondo del bloque manda sobre el del tipo', () => {
    expect(fondoDeBloque({ tipo: 'hero' })).toBe('suave');
    expect(fondoDeBloque({ tipo: 'hero', fondo: 'ninguno' })).toBe('ninguno');
    expect(fondoDeBloque({ tipo: 'texto', fondo: '#1e3a5f' })).toBe('#1e3a5f');
  });

  it('distingue el color propio de los fondos de la marca y le da su clase', () => {
    expect(esFondoPropio('#1e3a5f')).toBe(true);
    expect(esFondoPropio('secundario')).toBe(false);
    expect(claseDeFondo('secundario')).toBe('cms-fondo-secundario');
    expect(claseDeFondo('#1e3a5f')).toBe('cms-fondo-propio');
  });
});
