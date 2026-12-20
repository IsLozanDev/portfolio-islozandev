import { randomUUID } from 'node:crypto';
import { BLOQUES_MAXIMOS, archivosDeBloques, validarBloques } from '../src/domain/bloques/bloque.js';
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

describe('archivosDeBloques', () => {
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

  it('lista los siete estáticos y plat.sucursales como dinámico', () => {
    expect(registro.todos().map((tipo) => [tipo.codigo, tipo.dinamico])).toEqual([
      ['hero', false],
      ['texto', false],
      ['galeria', false],
      ['servicios', false],
      ['testimonios', false],
      ['mapa', false],
      ['llamada_accion', false],
      ['plat.sucursales', true],
    ]);
  });
});
