import type { Bloque } from '../src/domain/bloques/bloque.js';
import {
  PaginaEsPortadaError,
  PaginaNoPublicadaError,
  PaginaSinBloquesError,
  PaginaYaPublicadaError,
  SinBorradorError,
  SlugFijoError,
} from '../src/domain/errores.js';
import { EVENTOS_CMS } from '../src/domain/eventos-cms.js';
import { Pagina } from '../src/domain/pagina.js';
import { Slug } from '../src/domain/slug.js';

const CREADA_EN = new Date('2026-12-01T10:00:00Z');
const EDITADA_EN = new Date('2026-12-02T10:00:00Z');
const PUBLICADA_EN = new Date('2026-12-03T10:00:00Z');
const autoria = (ahora = EDITADA_EN, actor = 'usuario-2') => ({ actor, ahora });

const BLOQUE: Bloque = { id: '0b9c1f8e-3a52-4c1e-9d0a-7f3e2b1c4d5e', tipo: 'texto', contenido: { cuerpo: 'Hola' } };
let siguienteVersion = 0;
const versionId = () => `version-${++siguienteVersion}`;

function crearPagina({ esPortada = false, slug = 'especialistas' } = {}): Pagina {
  return Pagina.crear({
    id: 'pagina-1',
    versionId: versionId(),
    tenantId: 'tenant-a',
    sitioId: 'sitio-1',
    productoCodigo: 'PSI',
    slug: Slug.crear(slug),
    titulo: 'Nuestros especialistas',
    esPortada,
    actor: 'usuario-1',
    ahora: CREADA_EN,
  });
}

function guardar(pagina: Pagina, { titulo = 'Nuestros especialistas', slug = pagina.slug, bloques = [BLOQUE] } = {}): void {
  pagina.guardarBorrador({ versionId: versionId(), titulo, slug: Slug.crear(slug), bloques, ...autoria() });
}

function publicada({ esPortada = false } = {}): Pagina {
  const pagina = crearPagina({ esPortada });
  guardar(pagina);
  pagina.publicar(autoria(PUBLICADA_EN));
  pagina.pullEvents();
  return pagina;
}

describe('Pagina', () => {
  describe('crear', () => {
    it('nace en borrador con la versión 1 sin bloques, sin eventos y en versión 1 de bloqueo', () => {
      const pagina = crearPagina({ esPortada: true });

      expect(pagina).toMatchObject({
        estado: 'BORRADOR',
        esPortada: true,
        slug: 'especialistas',
        titulo: 'Nuestros especialistas',
        versionPublicada: null,
        publicada: null,
        version: 1,
        ultimoNumeroVersion: 1,
      });
      expect(pagina.borrador).toMatchObject({ numero: 1, estado: 'BORRADOR', bloques: [], creadoPor: 'usuario-1' });
      expect(pagina.pullEvents()).toEqual([]);
    });
  });

  describe('guardarBorrador', () => {
    it('actualiza el borrador existente sin crear versión y sube la versión de bloqueo', () => {
      const pagina = crearPagina();
      const idBorrador = pagina.borrador?.id;

      guardar(pagina, { titulo: 'Especialistas' });

      expect(pagina.borrador).toMatchObject({ id: idBorrador, numero: 1, titulo: 'Especialistas', bloques: [BLOQUE], actualizadoPor: 'usuario-2' });
      expect(pagina).toMatchObject({ version: 2, actualizadoEn: EDITADA_EN, titulo: 'Especialistas' });
    });

    it('en una página nunca publicada acepta cambiar el slug', () => {
      const pagina = crearPagina();

      guardar(pagina, { slug: 'equipo' });

      expect(pagina.slug).toBe('equipo');
    });

    it('en una página publicada sin borrador crea uno con el número siguiente y no toca la publicada', () => {
      const pagina = publicada();

      guardar(pagina, { titulo: 'Equipo clínico' });

      expect(pagina.borrador).toMatchObject({ numero: 2, estado: 'BORRADOR', titulo: 'Equipo clínico' });
      expect(pagina.publicada).toMatchObject({ numero: 1, estado: 'PUBLICADA', titulo: 'Nuestros especialistas' });
      expect(pagina.titulo).toBe('Equipo clínico');
      expect(pagina.pullEvents()).toEqual([]);
    });

    it('rechaza cambiar el slug de una página que se publicó alguna vez con SLUG_FIJO', () => {
      const pagina = publicada();

      expect(() => guardar(pagina, { slug: 'equipo' })).toThrow(SlugFijoError);
      expect(pagina.slug).toBe('especialistas');
    });
  });

  describe('publicar', () => {
    it('congela el borrador, deja la página PUBLICADA y publica cms.pagina.publicada (TR-CA-292)', () => {
      const pagina = crearPagina({ esPortada: true });
      guardar(pagina);

      expect(pagina.publicar(autoria(PUBLICADA_EN))).toBe(true);

      expect(pagina).toMatchObject({
        estado: 'PUBLICADA',
        versionPublicada: 1,
        borrador: null,
        primeraPublicacionEn: PUBLICADA_EN,
        publicadaEn: PUBLICADA_EN,
        versionArchivada: null,
      });
      expect(pagina.publicada).toMatchObject({ numero: 1, estado: 'PUBLICADA', publicadaEn: PUBLICADA_EN, publicadaPor: 'usuario-2' });
      expect(pagina.pullEvents()).toEqual([
        expect.objectContaining({
          eventType: EVENTOS_CMS.paginaPublicada,
          aggregateType: 'cms_pagina',
          aggregateId: 'pagina-1',
          payload: { pagina_id: 'pagina-1', sitio_id: 'sitio-1', producto_codigo: 'PSI', slug: 'especialistas', version: 1, es_portada: true },
        }),
      ]);
    });

    it('archiva la versión publicada anterior y conserva la fecha de la primera publicación', () => {
      const pagina = publicada();
      guardar(pagina, { titulo: 'Equipo' });
      const segundaPublicacion = new Date('2026-12-04T10:00:00Z');

      pagina.publicar(autoria(segundaPublicacion));

      expect(pagina.versionArchivada).toMatchObject({ numero: 1, estado: 'ARCHIVADA' });
      expect(pagina.publicada).toMatchObject({ numero: 2, estado: 'PUBLICADA', titulo: 'Equipo' });
      expect(pagina).toMatchObject({ versionPublicada: 2, primeraPublicacionEn: PUBLICADA_EN, publicadaEn: segundaPublicacion });
    });

    it('sobre una página publicada sin borrador no cambia nada ni publica evento (TR-RNF-008)', () => {
      const pagina = publicada();
      const version = pagina.version;

      expect(pagina.publicar(autoria())).toBe(false);

      expect(pagina.version).toBe(version);
      expect(pagina.pullEvents()).toEqual([]);
    });

    it('sobre una despublicada sin borrador vuelve a publicar la misma versión', () => {
      const pagina = publicada();
      pagina.despublicar(autoria());
      pagina.pullEvents();

      expect(pagina.publicar(autoria())).toBe(true);

      expect(pagina).toMatchObject({ estado: 'PUBLICADA', versionPublicada: 1, versionArchivada: null });
      expect(pagina.pullEvents()).toEqual([expect.objectContaining({ eventType: EVENTOS_CMS.paginaPublicada, payload: expect.objectContaining({ version: 1 }) })]);
    });

    it('rechaza un borrador sin bloques con PAGINA_SIN_BLOQUES', () => {
      const pagina = crearPagina();

      expect(() => pagina.publicar(autoria())).toThrow(PaginaSinBloquesError);
      expect(pagina.estado).toBe('BORRADOR');
    });
  });

  describe('despublicar', () => {
    it('deja la página DESPUBLICADA, conserva la versión y publica cms.pagina.despublicada', () => {
      const pagina = publicada();

      expect(pagina.despublicar(autoria())).toBe(true);

      expect(pagina).toMatchObject({ estado: 'DESPUBLICADA', versionPublicada: 1 });
      expect(pagina.publicada).toMatchObject({ numero: 1, estado: 'PUBLICADA' });
      expect(pagina.pullEvents()).toEqual([
        expect.objectContaining({
          eventType: EVENTOS_CMS.paginaDespublicada,
          payload: { pagina_id: 'pagina-1', sitio_id: 'sitio-1', producto_codigo: 'PSI', slug: 'especialistas' },
        }),
      ]);
    });

    it('repetido no cambia nada ni publica evento', () => {
      const pagina = publicada();
      pagina.despublicar(autoria());
      pagina.pullEvents();

      expect(pagina.despublicar(autoria())).toBe(false);
      expect(pagina.pullEvents()).toEqual([]);
    });

    it('rechaza una página nunca publicada con PAGINA_NO_PUBLICADA', () => {
      expect(() => crearPagina().despublicar(autoria())).toThrow(PaginaNoPublicadaError);
    });

    it('rechaza la portada con PAGINA_ES_PORTADA', () => {
      expect(() => publicada({ esPortada: true }).despublicar(autoria())).toThrow(PaginaEsPortadaError);
    });
  });

  describe('portada', () => {
    it('marcar una publicada la deja portada y publica cms.portada.cambiada con la anterior', () => {
      const pagina = publicada();

      expect(pagina.marcarPortada({ id: 'pagina-0', slug: 'inicio' }, autoria())).toBe(true);

      expect(pagina.esPortada).toBe(true);
      expect(pagina.pullEvents()).toEqual([
        expect.objectContaining({
          eventType: EVENTOS_CMS.portadaCambiada,
          payload: {
            sitio_id: 'sitio-1',
            producto_codigo: 'PSI',
            pagina_id: 'pagina-1',
            slug: 'especialistas',
            pagina_anterior_id: 'pagina-0',
            slug_anterior: 'inicio',
          },
        }),
      ]);
    });

    it('marcar la que ya es portada no cambia nada', () => {
      const pagina = publicada({ esPortada: true });

      expect(pagina.marcarPortada(null, autoria())).toBe(false);
      expect(pagina.pullEvents()).toEqual([]);
    });

    it.each([
      ['nunca publicada', () => crearPagina()],
      [
        'despublicada',
        () => {
          const pagina = publicada();
          pagina.despublicar(autoria());
          return pagina;
        },
      ],
    ])('rechaza marcar una página %s con PAGINA_NO_PUBLICADA', (_caso, preparar) => {
      expect(() => preparar().marcarPortada(null, autoria())).toThrow(PaginaNoPublicadaError);
    });

    it('quitar la portada la desmarca sin evento y sube la versión', () => {
      const pagina = publicada({ esPortada: true });
      const version = pagina.version;

      pagina.quitarPortada(autoria());

      expect(pagina.esPortada).toBe(false);
      expect(pagina.version).toBe(version + 1);
      expect(pagina.pullEvents()).toEqual([]);
    });
  });

  describe('eliminar', () => {
    it('admite una página nunca publicada que no es portada', () => {
      expect(() => crearPagina().exigirQuePuedaEliminarse()).not.toThrow();
    });

    it('rechaza una página que se publicó con PAGINA_YA_PUBLICADA, aunque esté despublicada', () => {
      const pagina = publicada();
      pagina.despublicar(autoria());

      expect(() => pagina.exigirQuePuedaEliminarse()).toThrow(PaginaYaPublicadaError);
    });

    it('rechaza la portada con PAGINA_ES_PORTADA', () => {
      expect(() => crearPagina({ esPortada: true }).exigirQuePuedaEliminarse()).toThrow(PaginaEsPortadaError);
    });
  });

  describe('descartarBorrador', () => {
    it('en una página publicada borra el borrador y deja la publicada intacta', () => {
      const pagina = publicada();
      guardar(pagina, { titulo: 'Cambio' });
      const idBorrador = pagina.borrador?.id;

      pagina.descartarBorrador(autoria());

      expect(pagina.borrador).toBeNull();
      expect(pagina.borradorDescartadoId).toBe(idBorrador);
      expect(pagina.publicada).toMatchObject({ numero: 1, titulo: 'Nuestros especialistas' });
      expect(pagina.titulo).toBe('Nuestros especialistas');
    });

    it('sin borrador rechaza con SIN_BORRADOR', () => {
      expect(() => publicada().descartarBorrador(autoria())).toThrow(SinBorradorError);
    });

    it('en una página nunca publicada rechaza con PAGINA_NO_PUBLICADA', () => {
      expect(() => crearPagina().descartarBorrador(autoria())).toThrow(PaginaNoPublicadaError);
    });

    it('el borrador siguiente toma el número después del descartado', () => {
      const pagina = publicada();
      guardar(pagina);
      pagina.descartarBorrador(autoria());

      guardar(pagina);

      expect(pagina.borrador?.numero).toBe(3);
    });
  });
});
