import { randomUUID } from 'node:crypto';
import {
  BLOQUES_MAXIMOS,
  IMAGENES_MINIMAS_GALERIA_LATERAL,
  SECUENCIAS_MAXIMAS_POR_PAGINA,
  anclasDeBloques,
  archivosDeBloques,
  validarBloques,
} from '../src/domain/bloques/bloque.js';
import { FONDOS_MARCA } from '../src/domain/bloques/fondo.js';
import { RegistroTiposBloque, TipoBloqueMalDeclaradoError, type TipoBloque } from '../src/domain/bloques/tipo-bloque.js';
import { TIPO_BLOQUE_SUCURSALES } from '../src/domain/bloques/tipo-sucursales.js';
import { TIPOS_BLOQUE_ESTATICOS } from '../src/domain/bloques/tipos-estaticos.js';
import { BloqueInvalidoError, PaginaDemasiadoGrandeError } from '../src/domain/errores.js';
import { ValidadorContenidoAjv } from '../src/infrastructure/ajv/validador-contenido.ajv.js';

const registro = new RegistroTiposBloque([...TIPOS_BLOQUE_ESTATICOS, TIPO_BLOQUE_SUCURSALES]);
const validador = new ValidadorContenidoAjv();
const ARCHIVO_ID = '0b9c1f8e-3a52-4c1e-9d0a-7f3e2b1c4d5e';
const OTRO_ARCHIVO_ID = '6e2d4c8a-1b3f-4a5e-8c7d-9e0f1a2b3c4d';
const imagen = (archivoId = ARCHIVO_ID) => ({ archivo_id: archivoId, alt: 'Fachada del local' });
const CAPA_ARCHIVO_ID = '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b';
const capa = (titulo: string, archivoId = CAPA_ARCHIVO_ID) => ({ imagen: imagen(archivoId), titulo, texto: 'Recién salido del horno' });
const secuencia = (capas: unknown[] = [capa('Las papas'), capa('El pollo')]) => ({
  antetitulo: 'Paso a paso',
  titulo: 'Así se arma un cuarto de pollo',
  base: imagen(),
  capas,
});
const galeria = (cantidad: number, disposicion?: string) => ({
  imagenes: Array.from({ length: cantidad }, () => imagen()),
  ...(disposicion ? { disposicion } : {}),
});

const bloque = (tipo: string, contenido: unknown) => ({ id: randomUUID(), tipo, contenido });
const validar = (...bloques: unknown[]) => validarBloques(bloques, registro, validador);

function errorDe(accion: () => unknown): BloqueInvalidoError {
  try {
    accion();
  } catch (error) {
    if (error instanceof BloqueInvalidoError) return error;
    throw error;
  }
  throw new Error('no falló');
}

/** Un contenido válido y uno inválido por tipo estático, con el campo que debe señalar el error. */
const CASOS: Array<[string, Record<string, unknown>, Record<string, unknown>, string]> = [
  [
    'hero',
    { titulo: 'Bienvenidos', subtitulo: 'Pollos a la brasa', imagen: imagen(), accion: { texto: 'Ver carta', enlace: '/carta' } },
    { titulo: '' },
    'contenido/titulo',
  ],
  ['texto', { titulo: 'Historia', cuerpo: 'Desde **1985** en Lima.' }, { titulo: 'Sin cuerpo' }, 'contenido/cuerpo'],
  [
    'galeria',
    { titulo: 'Local', imagenes: [{ ...imagen(), leyenda: 'Salón principal' }, imagen(OTRO_ARCHIVO_ID)] },
    { imagenes: [] },
    'contenido/imagenes',
  ],
  [
    'servicios',
    { items: [{ nombre: 'Terapia individual', descripcion: 'Sesiones de 50 minutos', precio: 'S/ 120' }] },
    { items: [{ nombre: 'Terapia', duracion: 50 }] },
    'contenido/items/0/duracion',
  ],
  [
    'testimonios',
    { titulo: 'Opiniones', items: [{ autor: 'Ana Quispe', cargo: 'Paciente', cita: 'Excelente atención', foto: imagen() }] },
    { items: [{ autor: 'Ana Quispe' }] },
    'contenido/items/0/cita',
  ],
  [
    'mapa',
    { direccion: 'Av. Arequipa 1234, Lima', latitud: -12.08, longitud: -77.03, zoom: 16 },
    { direccion: 'Av. Arequipa 1234, Lima', latitud: -12.08, longitud: -77.03, zoom: 21 },
    'contenido/zoom',
  ],
  [
    'llamada_accion',
    { titulo: 'Reserva tu cita', texto: 'Atendemos de lunes a sábado', accion: { texto: 'Escríbenos', enlace: 'mailto:citas@consultorio.pe' } },
    { titulo: 'Reserva tu cita', accion: { texto: 'Escríbenos' } },
    'contenido/accion/enlace',
  ],
  ['secuencia', secuencia(), { titulo: 'Sin base', capas: [capa('Uno'), capa('Dos')] }, 'contenido/base'],
  ['cinta', { frases: ['Leña de algarrobo', 'Desde 1998'] }, { frases: ['Sola'] }, 'contenido/frases'],
];

describe('validarBloques', () => {
  it.each(CASOS)('acepta un bloque %s válido', (tipo, valido) => {
    const [resultado] = validar(bloque(tipo, valido));

    expect(resultado).toMatchObject({ tipo, contenido: valido });
  });

  it.each(CASOS)('rechaza un bloque %s inválido con el índice y el campo', (tipo, _valido, invalido, campo) => {
    const error = errorDe(() => validar(bloque('texto', { cuerpo: 'Primero' }), bloque(tipo, invalido)));

    expect(error.code).toBe('BLOQUE_INVALIDO');
    expect(error.indice).toBe(1);
    expect(error.campo).toBe(campo);
  });

  it('acepta un bloque dinámico plat.sucursales', () => {
    const [resultado] = validar(bloque('plat.sucursales', { titulo: 'Nuestros locales', mostrar_telefono: true, mostrar_mapa: false }));

    expect(resultado?.tipo).toBe('plat.sucursales');
  });

  it('rechaza un tipo desconocido', () => {
    expect(errorDe(() => validar(bloque('carrusel', {}))).campo).toBe('tipo');
  });

  it('rechaza un id que no es uuid o que está repetido', () => {
    const repetido = bloque('texto', { cuerpo: 'Uno' });

    expect(errorDe(() => validar({ ...repetido, id: 'b1' })).campo).toBe('id');
    expect(errorDe(() => validar(repetido, { ...repetido })).indice).toBe(1);
  });

  it(`rechaza más de ${BLOQUES_MAXIMOS} bloques con PAGINA_DEMASIADO_GRANDE`, () => {
    const bloques = Array.from({ length: BLOQUES_MAXIMOS + 1 }, () => bloque('texto', { cuerpo: 'Hola' }));

    expect(() => validarBloques(bloques, registro, validador)).toThrow(PaginaDemasiadoGrandeError);
    expect(validarBloques(bloques.slice(1), registro, validador)).toHaveLength(BLOQUES_MAXIMOS);
  });

  it('rechaza más de 256 KB con PAGINA_DEMASIADO_GRANDE', () => {
    const bloques = Array.from({ length: 27 }, () => bloque('texto', { cuerpo: 'a'.repeat(10_000) }));

    expect(() => validarBloques(bloques, registro, validador)).toThrow(PaginaDemasiadoGrandeError);
  });

  it('rechaza HTML en el Markdown y acepta un < suelto', () => {
    expect(errorDe(() => validar(bloque('texto', { cuerpo: 'Hola <script>alert(1)</script>' }))).campo).toBe('contenido/cuerpo');
    expect(errorDe(() => validar(bloque('texto', { cuerpo: 'Fin </p>' }))).campo).toBe('contenido/cuerpo');
    expect(errorDe(() => validar(bloque('texto', { cuerpo: 'Oculto <!-- comentario -->' }))).campo).toBe('contenido/cuerpo');
    expect(validar(bloque('texto', { cuerpo: 'Sabemos que 2 < 3 y que 5 > 4' }))).toHaveLength(1);
  });

  it.each(['javascript:alert(1)', 'http://inseguro.pe', '//otro-sitio.pe', 'data:text/html,hola', 'contacto'])(
    'rechaza el enlace %s',
    (enlace) => {
      const error = errorDe(() => validar(bloque('llamada_accion', { titulo: 'Escríbenos', accion: { texto: 'Ir', enlace } })));

      expect(error.campo).toBe('contenido/accion/enlace');
    },
  );

  it.each(['/contacto', '/especialistas#equipo', 'https://wa.me/51987654321', 'mailto:hola@donlucho.pe', 'tel:+51 1 234-5678'])(
    'acepta el enlace %s',
    (enlace) => {
      expect(validar(bloque('llamada_accion', { titulo: 'Escríbenos', accion: { texto: 'Ir', enlace } }))).toHaveLength(1);
    },
  );

  it('rechaza una imagen sin alt o con un archivo_id que no es uuid', () => {
    expect(errorDe(() => validar(bloque('hero', { titulo: 'Hola', imagen: { archivo_id: ARCHIVO_ID } }))).campo).toBe('contenido/imagen/alt');
    expect(errorDe(() => validar(bloque('hero', { titulo: 'Hola', imagen: { archivo_id: ARCHIVO_ID, alt: '' } }))).campo).toBe(
      'contenido/imagen/alt',
    );
    expect(errorDe(() => validar(bloque('hero', { titulo: 'Hola', imagen: { archivo_id: 'logo.png', alt: 'Logo' } }))).campo).toBe(
      'contenido/imagen/archivo_id',
    );
  });

  it('rechaza una lista que no es lista o un bloque que no es objeto', () => {
    expect(() => validarBloques({}, registro, validador)).toThrow(BloqueInvalidoError);
    expect(errorDe(() => validar('texto')).campo).toBe('bloque');
  });
});

describe('movimiento en los bloques (84c)', () => {
  it.each([
    ['hero', { titulo: 'Hola', animacion: 'parallax' }],
    ['texto', { cuerpo: 'Hola', animacion: 'aparecer' }],
    ['servicios', { items: [{ nombre: 'Delivery' }], animacion: 'aparecer' }],
    ['testimonios', { items: [{ autor: 'Ana', cita: 'Muy rico' }], animacion: 'ninguna' }],
    ['mapa', { direccion: 'Av. La Mar 123', latitud: -12.1, longitud: -77.0, zoom: 15, animacion: 'aparecer' }],
    ['llamada_accion', { titulo: 'Pide ya', accion: { texto: 'Pedir', enlace: '/carta' }, animacion: 'aparecer' }],
    ['galeria', { ...galeria(1), animacion: 'aparecer' }],
  ])('acepta la animación de su tipo en %s', (tipo, contenido) => {
    expect(validar(bloque(tipo, contenido))).toHaveLength(1);
  });

  it.each([
    ['texto', { cuerpo: 'Hola', animacion: 'parallax' }],
    ['hero', { titulo: 'Hola', animacion: 'aparecer' }],
    ['galeria', { ...galeria(1), animacion: 'girar' }],
  ])('rechaza en %s una animación fuera de las de su tipo', (tipo, contenido) => {
    const error = errorDe(() => validar(bloque(tipo, contenido)));

    expect(error.code).toBe('BLOQUE_INVALIDO');
    expect(error.campo).toBe('contenido/animacion');
  });

  it.each([1, 9])('rechaza una cinta con %i frases', (cantidad) => {
    const frases = Array.from({ length: cantidad }, (_, indice) => `Frase ${indice + 1}`);

    expect(errorDe(() => validar(bloque('cinta', { frases }))).campo).toBe('contenido/frases');
  });

  it.each([1, 7])('rechaza una secuencia con %i capas', (cantidad) => {
    const capas = Array.from({ length: cantidad }, (_, indice) => capa(`Capa ${indice + 1}`));

    expect(errorDe(() => validar(bloque('secuencia', secuencia(capas)))).campo).toBe('contenido/capas');
  });

  it('rechaza una secuencia con una capa o la base sin alt', () => {
    const capaSinAlt = { ...capa('El pollo'), imagen: { archivo_id: CAPA_ARCHIVO_ID } };
    const sinBaseAlt = { ...secuencia(), base: { archivo_id: ARCHIVO_ID, alt: '' } };

    expect(errorDe(() => validar(bloque('secuencia', secuencia([capa('Las papas'), capaSinAlt])))).campo).toBe(
      'contenido/capas/1/imagen/alt',
    );
    expect(errorDe(() => validar(bloque('secuencia', sinBaseAlt))).campo).toBe('contenido/base/alt');
  });

  it(`rechaza la secuencia número ${SECUENCIAS_MAXIMAS_POR_PAGINA + 1} de la página`, () => {
    const dos = [bloque('secuencia', secuencia()), bloque('texto', { cuerpo: 'Entre medio' }), bloque('secuencia', secuencia())];

    expect(validar(...dos)).toHaveLength(3);
    const error = errorDe(() => validar(...dos, bloque('secuencia', secuencia())));
    expect(error.indice).toBe(3);
    expect(error.campo).toBe('tipo');
  });

  it(`rechaza una galería lateral con menos de ${IMAGENES_MINIMAS_GALERIA_LATERAL} imágenes y acepta la rejilla`, () => {
    const error = errorDe(() => validar(bloque('galeria', galeria(IMAGENES_MINIMAS_GALERIA_LATERAL - 1, 'lateral'))));

    expect(error.campo).toBe('contenido/imagenes');
    expect(validar(bloque('galeria', galeria(IMAGENES_MINIMAS_GALERIA_LATERAL, 'lateral')))).toHaveLength(1);
    expect(validar(bloque('galeria', galeria(2, 'rejilla')))).toHaveLength(1);
    expect(errorDe(() => validar(bloque('galeria', galeria(3, 'carrusel')))).campo).toBe('contenido/disposicion');
  });
});

describe('ancla de sección (84d)', () => {
  const texto = (ancla?: unknown) => ({ ...bloque('texto', { cuerpo: 'Desde 1998' }), ...(ancla === undefined ? {} : { ancla }) });

  it('acepta un ancla en cualquier tipo, también en plat.sucursales, y anclasDeBloques las lista en orden', () => {
    const sucursales = { ...bloque('plat.sucursales', { titulo: 'Nuestros locales', mostrar_telefono: true, mostrar_mapa: false }), ancla: 'locales' };
    const validados = validar(texto('carta'), texto(), sucursales);

    expect(validados.map((validado) => validado.ancla)).toEqual(['carta', undefined, 'locales']);
    expect(anclasDeBloques(validados)).toEqual(['carta', 'locales']);
  });

  it('un bloque sin ancla no lleva la clave', () => {
    const [validado] = validar(texto());

    expect(validado).not.toHaveProperty('ancla');
  });

  it.each(['Carta', 'la carta', 'carta-', 'a'.repeat(41), '', 7])('rechaza el ancla %p en el campo ancla', (ancla) => {
    const error = errorDe(() => validar(texto(ancla)));

    expect(error).toMatchObject({ code: 'BLOQUE_INVALIDO', indice: 0, campo: 'ancla' });
  });

  it('acepta un ancla de 40 caracteres con dígitos y guiones', () => {
    const ancla = `carta-2026-${'a'.repeat(29)}`;

    expect(validar(texto(ancla))[0]?.ancla).toBe(ancla);
  });

  it('rechaza un ancla repetida en el segundo bloque que la usa', () => {
    const error = errorDe(() => validar(texto('carta'), texto('locales'), texto('carta')));

    expect(error).toMatchObject({ code: 'BLOQUE_INVALIDO', indice: 2, campo: 'ancla' });
  });
});

describe('fondo de sección (84e)', () => {
  const texto = (fondo?: unknown) => ({ ...bloque('texto', { cuerpo: 'Desde 1998' }), ...(fondo === undefined ? {} : { fondo }) });

  it.each([...FONDOS_MARCA])('acepta el fondo de la marca %p y lo devuelve igual', (fondo) => {
    expect(validar(texto(fondo))[0]?.fondo).toBe(fondo);
  });

  it('acepta un color propio y lo guarda en minúsculas', () => {
    expect(validar(texto('#1E6FD9'))[0]?.fondo).toBe('#1e6fd9');
  });

  it('acepta un fondo en un tipo del producto sin tocar su esquema', () => {
    const sucursales = { ...bloque('plat.sucursales', { titulo: 'Nuestros locales', mostrar_telefono: true, mostrar_mapa: false }), fondo: 'suave' };

    expect(validar(sucursales)[0]?.fondo).toBe('suave');
  });

  it('un bloque sin fondo no lleva la clave', () => {
    const [validado] = validar(texto());

    expect(validado).not.toHaveProperty('fondo');
  });

  it.each(['rojo', 'Suave', '#fff', '#12345g', '1e6fd9', '', 7, null])('rechaza el fondo %p en el campo fondo con su índice', (fondo) => {
    const error = errorDe(() => validar(texto(), texto(), texto(fondo)));

    expect(error).toMatchObject({ code: 'BLOQUE_INVALIDO', indice: 2, campo: 'fondo' });
  });
});

describe('archivosDeBloques', () => {
  it('devuelve la base y las capas de una secuencia', () => {
    const bloques = validar(bloque('secuencia', secuencia([capa('Las papas'), capa('El pollo', OTRO_ARCHIVO_ID)])));

    expect(archivosDeBloques(bloques, registro)).toEqual([ARCHIVO_ID, CAPA_ARCHIVO_ID, OTRO_ARCHIVO_ID]);
  });


  it('junta las imágenes de hero, galería y testimonios', () => {
    const bloques = validar(
      bloque('hero', { titulo: 'Hola', imagen: imagen() }),
      bloque('galeria', { imagenes: [imagen(OTRO_ARCHIVO_ID)] }),
      bloque('testimonios', { items: [{ autor: 'Ana', cita: 'Muy bien', foto: imagen() }, { autor: 'Luis', cita: 'Bien' }] }),
      bloque('texto', { cuerpo: 'Sin imágenes' }),
    );

    expect(archivosDeBloques(bloques, registro)).toEqual([ARCHIVO_ID, OTRO_ARCHIVO_ID, ARCHIVO_ID]);
  });
});

describe('RegistroTiposBloque', () => {
  const tipoDePrueba: TipoBloque = {
    codigo: 'rest.carta',
    nombre: 'Carta',
    dinamico: true,
    esquema: { type: 'object', properties: { categoria: { type: 'string', title: 'Categoría' } }, additionalProperties: false },
    archivosDe: () => [],
  };

  it('acepta un tipo de producto registrado desde fuera de cms', () => {
    const conProducto = new RegistroTiposBloque([...TIPOS_BLOQUE_ESTATICOS, tipoDePrueba]);

    expect(validarBloques([bloque('rest.carta', { categoria: 'Brasas' })], conProducto, validador)).toHaveLength(1);
  });

  it('falla con dos tipos del mismo código', () => {
    expect(() => new RegistroTiposBloque([...TIPOS_BLOQUE_ESTATICOS, TIPO_BLOQUE_SUCURSALES, TIPO_BLOQUE_SUCURSALES])).toThrow(
      TipoBloqueMalDeclaradoError,
    );
  });

  it('falla con un tipo dinámico sin producto en el código o sin title en sus propiedades', () => {
    expect(() => new RegistroTiposBloque([{ ...tipoDePrueba, codigo: 'carta' }])).toThrow(TipoBloqueMalDeclaradoError);
    expect(
      () =>
        new RegistroTiposBloque([
          { ...tipoDePrueba, esquema: { type: 'object', properties: { categoria: { type: 'string' } }, additionalProperties: false } },
        ]),
    ).toThrow(TipoBloqueMalDeclaradoError);
  });

  it('lista los nueve estáticos y plat.sucursales como dinámico', () => {
    expect(registro.todos().map((tipo) => [tipo.codigo, tipo.dinamico])).toEqual([
      ['hero', false],
      ['texto', false],
      ['galeria', false],
      ['servicios', false],
      ['testimonios', false],
      ['mapa', false],
      ['llamada_accion', false],
      ['secuencia', false],
      ['cinta', false],
      ['plat.sucursales', true],
    ]);
  });
});
