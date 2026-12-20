import { faltaLibroReclamaciones, MARCO_SIN_CONFIGURAR, resumenDeMarco, type MarcoSitio } from './marco';

const LIBRO = { pagina_id: null, url: 'https://reclamos.donlucho.pe', href: 'https://reclamos.donlucho.pe', publicada: true };

describe('resumenDeMarco (84d)', () => {
  it('sin nombre es «Sin configurar» y no advierte del libro', () => {
    expect(resumenDeMarco(MARCO_SIN_CONFIGURAR)).toBe('Sin configurar');
    expect(faltaLibroReclamaciones(MARCO_SIN_CONFIGURAR)).toBe(false);
  });

  it('nombre, lo que tiene y el libro', () => {
    const marco: MarcoSitio = {
      nombre: 'Pollería Don Lucho',
      contacto: { telefono: '01 555 0134' },
      horario: [{ dias: 'Lunes', horas: '12:00 a 23:00' }],
      redes: { facebook: 'https://facebook.com/a', instagram: 'https://instagram.com/a' },
      navegacion: [],
      legales: { libro_reclamaciones: LIBRO },
    };
    expect(resumenDeMarco(marco)).toBe('Pollería Don Lucho · contacto, horario y 2 redes · libro de reclamaciones enlazado');
    expect(faltaLibroReclamaciones(marco)).toBe(false);
  });

  it('solo el nombre: sin libro de reclamaciones', () => {
    const marco: MarcoSitio = { nombre: 'Consultorio Rivera', redes: { tiktok: 'https://tiktok.com/@a' }, navegacion: [], legales: {} };
    expect(resumenDeMarco(marco)).toBe('Consultorio Rivera · 1 red · sin libro de reclamaciones');
    expect(faltaLibroReclamaciones(marco)).toBe(true);
  });
});
