import { MarcoInvalidoError } from '../src/domain/errores.js';
import {
  CORREO_MAXIMO,
  DIRECCION_MAXIMA,
  ETIQUETA_ENLACE_MAXIMA,
  FILAS_HORARIO_MAXIMAS,
  FRASE_MAXIMA,
  MARCO_VACIO,
  MarcoSitio,
  NAVEGACION_MAXIMA,
  NOMBRE_SITIO_MAXIMO,
  RAZON_SOCIAL_MAXIMA,
  TELEFONO_MAXIMO,
  TEXTO_HORARIO_MAXIMO,
  URL_LEGAL_MAXIMA,
  URL_RED_MAXIMA,
} from '../src/domain/marco.js';

const PORTADA_ID = '0b9c1f8e-3a52-4c1e-9d0a-7f3e2b1c4d5e';
const CARTA_ID = '6e2d4c8a-1b3f-4a5e-8c7d-9e0f1a2b3c4d';
const NOMBRE = 'Pollería Don Lucho';

const texto = (longitud: number) => 'a'.repeat(longitud);
const urlDeLongitud = (base: string, longitud: number) => `${base}${'a'.repeat(longitud - base.length)}`;
const conNombre = (resto: Record<string, unknown> = {}) => ({ nombre: NOMBRE, ...resto });
const fila = (dias = 'Lunes a jueves', horas = '12:00 a 23:00') => ({ dias, horas });
const enlace = (paginaId: string, resto: Record<string, unknown> = {}) => ({ pagina_id: paginaId, ...resto });
const enlacesDistintos = (cantidad: number) =>
  Array.from({ length: cantidad }, (_, indice) => enlace(PORTADA_ID, { ancla: `seccion-${indice}`, etiqueta: `Sección ${indice}` }));

function errorDe(entrada: unknown): MarcoInvalidoError {
  try {
    MarcoSitio.crear(entrada);
  } catch (error) {
    if (error instanceof MarcoInvalidoError) return error;
    throw error;
  }
  throw new Error('se esperaba MARCO_INVALIDO');
}

const MARCO_COMPLETO = {
  nombre: NOMBRE,
  frase: 'Pollo a la brasa a la leña de algarrobo.',
  contacto: { direccion: 'Av. La Mar 1234, Miraflores', telefono: '01 555 0134', whatsapp: '955 501 340', correo: 'hola@donlucho.pe' },
  horario: [fila(), fila('Domingo', '12:00 a 22:00')],
  redes: { facebook: 'https://facebook.com/donlucho', instagram: 'https://www.instagram.com/donlucho' },
  navegacion: [enlace(CARTA_ID), enlace(PORTADA_ID, { ancla: 'locales', etiqueta: 'Locales' })],
  legales: { libro_reclamaciones: { url: 'https://reclamos.donlucho.pe' }, privacidad: { pagina_id: CARTA_ID } },
  razon_social: 'Inversiones Don Lucho S.A.C. · RUC 20512345678',
};

describe('MarcoSitio', () => {
  it('el marco vacío no tiene datos', () => {
    expect(MARCO_VACIO.estaVacio).toBe(true);
    expect(MARCO_VACIO.datos).toEqual({});
  });

  it('acepta un marco solo con nombre y lo recorta', () => {
    const marco = MarcoSitio.crear({ nombre: `  ${NOMBRE}  ` });
    expect(marco.datos).toEqual({ nombre: NOMBRE });
    expect(marco.estaVacio).toBe(false);
  });

  it('sin nombre, o con el nombre en blanco, da MARCO_INVALIDO en nombre', () => {
    expect(errorDe({}).campo).toBe('nombre');
    expect(errorDe({ nombre: '   ' }).campo).toBe('nombre');
  });

  it('acepta el marco completo y guarda el WhatsApp sin espacios', () => {
    const marco = MarcoSitio.crear(MARCO_COMPLETO);
    expect(marco.datos).toEqual({ ...MARCO_COMPLETO, contacto: { ...MARCO_COMPLETO.contacto, whatsapp: '955501340' } });
  });

  it('no guarda los campos opcionales vacíos ni los grupos que quedan sin datos', () => {
    const marco = MarcoSitio.crear(
      conNombre({ frase: '', contacto: { telefono: ' ' }, horario: [], redes: { tiktok: '' }, navegacion: [], legales: {} }),
    );
    expect(marco.datos).toEqual({ nombre: NOMBRE });
  });

  it('guarda el texto tal cual, sin interpretar HTML', () => {
    expect(MarcoSitio.crear(conNombre({ frase: '<b>Desde 1998</b>' })).datos.frase).toBe('<b>Desde 1998</b>');
  });

  it('rechaza un campo desconocido, también dentro de un grupo', () => {
    expect(errorDe(conNombre({ logo: 'x' })).campo).toBe('marco/logo');
    expect(errorDe(conNombre({ contacto: { fax: '1' } })).campo).toBe('contacto/fax');
  });

  it('rechaza un marco que no es objeto', () => {
    expect(errorDe([]).campo).toBe('marco');
    expect(errorDe(null).campo).toBe('marco');
  });

  describe('límites de texto', () => {
    it.each([
      ['nombre', { nombre: texto(NOMBRE_SITIO_MAXIMO + 1) }],
      ['frase', conNombre({ frase: texto(FRASE_MAXIMA + 1) })],
      ['contacto/direccion', conNombre({ contacto: { direccion: texto(DIRECCION_MAXIMA + 1) } })],
      ['contacto/telefono', conNombre({ contacto: { telefono: '1'.repeat(TELEFONO_MAXIMO + 1) } })],
      ['contacto/correo', conNombre({ contacto: { correo: `${texto(CORREO_MAXIMO)}@x.pe` } })],
      ['horario/0/dias', conNombre({ horario: [fila(texto(TEXTO_HORARIO_MAXIMO + 1))] })],
      ['horario/0/horas', conNombre({ horario: [fila('Lunes', texto(TEXTO_HORARIO_MAXIMO + 1))] })],
      ['redes/facebook', conNombre({ redes: { facebook: urlDeLongitud('https://facebook.com/', URL_RED_MAXIMA + 1) } })],
      ['navegacion/0/etiqueta', conNombre({ navegacion: [enlace(CARTA_ID, { etiqueta: texto(ETIQUETA_ENLACE_MAXIMA + 1) })] })],
      ['legales/terminos/url', conNombre({ legales: { terminos: { url: urlDeLongitud('https://x.pe/', URL_LEGAL_MAXIMA + 1) } } })],
      ['razon_social', conNombre({ razon_social: texto(RAZON_SOCIAL_MAXIMA + 1) })],
    ])('%s pasado de su máximo da MARCO_INVALIDO', (campo, entrada) => {
      expect(errorDe(entrada).campo).toBe(campo);
    });

    it('acepta cada texto en su máximo', () => {
      const marco = MarcoSitio.crear({
        nombre: texto(NOMBRE_SITIO_MAXIMO),
        frase: texto(FRASE_MAXIMA),
        contacto: { direccion: texto(DIRECCION_MAXIMA), telefono: '1'.repeat(TELEFONO_MAXIMO) },
        horario: [fila(texto(TEXTO_HORARIO_MAXIMO), texto(TEXTO_HORARIO_MAXIMO))],
        redes: { facebook: urlDeLongitud('https://facebook.com/', URL_RED_MAXIMA) },
        navegacion: [enlace(CARTA_ID, { etiqueta: texto(ETIQUETA_ENLACE_MAXIMA) })],
        legales: { terminos: { url: urlDeLongitud('https://x.pe/', URL_LEGAL_MAXIMA) } },
        razon_social: texto(RAZON_SOCIAL_MAXIMA),
      });
      expect(marco.estaVacio).toBe(false);
    });

    it('rechaza un texto que no es texto', () => {
      expect(errorDe(conNombre({ frase: 12 })).campo).toBe('frase');
    });
  });

  describe('contacto', () => {
    it.each(['01 555 0134', '+51 (1) 555-0134'])('acepta el teléfono %s', (telefono) => {
      expect(MarcoSitio.crear(conNombre({ contacto: { telefono } })).datos.contacto?.telefono).toBe(telefono);
    });

    it('rechaza un teléfono con letras', () => {
      expect(errorDe(conNombre({ contacto: { telefono: '01 555 CASA' } })).campo).toBe('contacto/telefono');
    });

    it.each(['812345678', '95550134', '9555013401', '+51955501340'])('rechaza el WhatsApp %s', (whatsapp) => {
      expect(errorDe(conNombre({ contacto: { whatsapp } })).campo).toBe('contacto/whatsapp');
    });

    it('rechaza un correo sin dominio', () => {
      expect(errorDe(conNombre({ contacto: { correo: 'hola@donlucho' } })).campo).toBe('contacto/correo');
    });
  });

  describe('horario', () => {
    it(`admite ${FILAS_HORARIO_MAXIMAS} filas y rechaza la siguiente`, () => {
      const horario = Array.from({ length: FILAS_HORARIO_MAXIMAS }, () => fila());
      expect(MarcoSitio.crear(conNombre({ horario })).datos.horario).toHaveLength(FILAS_HORARIO_MAXIMAS);
      expect(errorDe(conNombre({ horario: [...horario, fila()] })).campo).toBe('horario');
    });

    it('exige días y horas en cada fila', () => {
      expect(errorDe(conNombre({ horario: [{ dias: 'Lunes' }] })).campo).toBe('horario/0/horas');
    });
  });

  describe('redes', () => {
    it('acepta un subdominio de la red', () => {
      expect(MarcoSitio.crear(conNombre({ redes: { tiktok: 'https://www.tiktok.com/@donlucho' } })).datos.redes).toEqual({
        tiktok: 'https://www.tiktok.com/@donlucho',
      });
    });

    it.each([
      ['instagram', 'https://facebook.com/donlucho'],
      ['instagram', 'https://instagram.com.ejemplo.pe/donlucho'],
      ['facebook', 'http://facebook.com/donlucho'],
      ['tiktok', 'tiktok.com/@donlucho'],
    ])('rechaza en %s la dirección %s', (red, url) => {
      expect(errorDe(conNombre({ redes: { [red]: url } })).campo).toBe(`redes/${red}`);
    });
  });

  describe('navegación', () => {
    it(`admite ${NAVEGACION_MAXIMA} enlaces y rechaza el siguiente`, () => {
      expect(MarcoSitio.crear(conNombre({ navegacion: enlacesDistintos(NAVEGACION_MAXIMA) })).datos.navegacion).toHaveLength(
        NAVEGACION_MAXIMA,
      );
      expect(errorDe(conNombre({ navegacion: enlacesDistintos(NAVEGACION_MAXIMA + 1) })).campo).toBe('navegacion');
    });

    it('rechaza el mismo par página y ancla dos veces', () => {
      const repetido = enlace(PORTADA_ID, { ancla: 'carta', etiqueta: 'Carta' });
      expect(errorDe(conNombre({ navegacion: [repetido, { ...repetido, etiqueta: 'La carta' }] })).campo).toBe('navegacion/1');
      expect(errorDe(conNombre({ navegacion: [enlace(CARTA_ID), enlace(CARTA_ID)] })).campo).toBe('navegacion/1');
    });

    it('acepta la misma página con y sin ancla', () => {
      const navegacion = [enlace(PORTADA_ID), enlace(PORTADA_ID, { ancla: 'carta', etiqueta: 'Carta' })];
      expect(MarcoSitio.crear(conNombre({ navegacion })).datos.navegacion).toEqual(navegacion);
    });

    it('un enlace con ancla y sin etiqueta da MARCO_INVALIDO en la etiqueta', () => {
      expect(errorDe(conNombre({ navegacion: [enlace(PORTADA_ID, { ancla: 'carta' })] })).campo).toBe('navegacion/0/etiqueta');
    });

    it.each(['Carta', 'la carta', '-carta', texto(41)])('rechaza el ancla %s', (ancla) => {
      expect(errorDe(conNombre({ navegacion: [enlace(PORTADA_ID, { ancla, etiqueta: 'Carta' })] })).campo).toBe('navegacion/0/ancla');
    });

    it('rechaza un pagina_id que no es uuid y guarda el uuid en minúsculas', () => {
      expect(errorDe(conNombre({ navegacion: [enlace('carta')] })).campo).toBe('navegacion/0/pagina_id');
      expect(MarcoSitio.crear(conNombre({ navegacion: [enlace(CARTA_ID.toUpperCase())] })).datos.navegacion).toEqual([enlace(CARTA_ID)]);
    });
  });

  describe('enlaces legales', () => {
    it('rechaza pagina_id y url a la vez, o ninguno', () => {
      expect(errorDe(conNombre({ legales: { privacidad: { pagina_id: CARTA_ID, url: 'https://x.pe' } } })).campo).toBe(
        'legales/privacidad',
      );
      expect(errorDe(conNombre({ legales: { privacidad: {} } })).campo).toBe('legales/privacidad');
    });

    it('rechaza una url sin https://', () => {
      expect(errorDe(conNombre({ legales: { libro_reclamaciones: { url: 'http://reclamos.pe' } } })).campo).toBe(
        'legales/libro_reclamaciones/url',
      );
    });

    it('rechaza un enlace legal desconocido', () => {
      expect(errorDe(conNombre({ legales: { cookies: { url: 'https://x.pe' } } })).campo).toBe('legales/cookies');
    });
  });

  it('destinosEnlazados lista las páginas de la navegación, con su ancla, y de los enlaces legales', () => {
    expect(MarcoSitio.crear(MARCO_COMPLETO).destinosEnlazados()).toEqual([
      { campo: 'navegacion/0', paginaId: CARTA_ID },
      { campo: 'navegacion/1', paginaId: PORTADA_ID, ancla: 'locales' },
      { campo: 'legales/privacidad', paginaId: CARTA_ID },
    ]);
  });
});
