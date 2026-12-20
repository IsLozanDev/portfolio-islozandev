import { claveUbicacion, hashCortoDireccion, normalizarDireccion } from '../src/application/clave-ubicacion.js';

describe('clave de la caché de ubicaciones (84h)', () => {
  it('normaliza mayúsculas, espacios al borde y espacios repetidos', () => {
    expect(normalizarDireccion('  Av. LA MAR   1234,\tMiraflores ')).toBe('av. la mar 1234, miraflores');
  });

  it('pasa a NFC: una tilde compuesta y una precompuesta dan lo mismo', () => {
    const descompuesta = 'Unio\u0301n';
    expect(normalizarDireccion(descompuesta)).toBe(normalizarDireccion('Unión'));
  });

  it('la misma dirección escrita distinto cae en la misma clave', () => {
    expect(claveUbicacion('pe', 'Av. La Mar 1234, Miraflores')).toBe(claveUbicacion('pe', '  av. la mar  1234, MIRAFLORES'));
  });

  it('la clave lleva el país y el hash, nunca el texto', () => {
    const clave = claveUbicacion('pe', 'Av. La Mar 1234, Miraflores');
    expect(clave).toMatch(/^cms:geo:v1:pe:[0-9a-f]{64}$/);
    expect(clave.toLowerCase()).not.toContain('mar');
    expect(claveUbicacion('cl', 'Av. La Mar 1234, Miraflores')).not.toBe(clave);
  });

  it('a los logs van los primeros 8 caracteres del hash', () => {
    const clave = claveUbicacion('pe', 'Av. La Mar 1234');
    expect(hashCortoDireccion('Av. La Mar 1234')).toBe(clave.split(':').at(-1)?.slice(0, 8));
  });
});
