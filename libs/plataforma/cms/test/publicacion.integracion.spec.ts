import { randomUUID } from 'node:crypto';
import { ConsultarPaginas } from '../src/application/consultar-paginas.js';
import { CrearPagina } from '../src/application/crear-pagina.js';
import { CrearSitio } from '../src/application/crear-sitio.js';
import { GuardarBorrador } from '../src/application/guardar-borrador.js';
import { DespublicarPagina, MarcarPortada, PublicarPagina } from '../src/application/publicacion-paginas.js';
import type { DetallePagina } from '../src/application/vista-pagina.js';
import { EVENTOS_CMS } from '../src/domain/eventos-cms.js';
import { VERSIONES_ARCHIVADAS_MAXIMAS } from '../src/domain/limites-pagina.js';
import { crearEntornoCms, type EntornoCms } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

describeConDb('TR-CMS: publicar, despublicar y portada sobre PostgreSQL 16 (spec 84)', () => {
  let entorno: EntornoCms;
  let tenant: string;
  let sitio: string;
  let portadaInicial: DetallePagina;

  const errorDe = async (promesa: Promise<unknown>) => promesa.then(() => null, (error: { code?: string }) => error.code);
  const en = <T>(trabajo: () => Promise<T>) => entorno.en(tenant, trabajo);
  const crear = (slug: string, titulo = 'Una página') => en(() => new CrearPagina(entorno.dependencias).ejecutar(sitio, { titulo, slug }));
  const obtener = (paginaId: string) => en(() => new ConsultarPaginas(entorno.dependencias).obtener(paginaId));
  const texto = (cuerpo: string) => ({ id: randomUUID(), tipo: 'texto', contenido: { cuerpo } });
  const guardar = (pagina: DetallePagina, bloques: unknown[] = [texto('Hola')], titulo = pagina.titulo) =>
    en(() => new GuardarBorrador(entorno.dependencias).ejecutar(pagina.id, { titulo, slug: pagina.slug, bloques, version: pagina.version }));
  const publicar = (pagina: DetallePagina) => en(() => new PublicarPagina(entorno.dependencias).ejecutar(pagina.id, pagina.version));
  const despublicar = (pagina: DetallePagina) => en(() => new DespublicarPagina(entorno.dependencias).ejecutar(pagina.id, pagina.version));
  const marcarPortada = (pagina: DetallePagina) => en(() => new MarcarPortada(entorno.dependencias).ejecutar(pagina.id, pagina.version));
  const publicada = async (slug: string, bloques?: unknown[]) => publicar(await guardar(await crear(slug), bloques));
  const eventosDe = async (paginaId: string) => (await entorno.outbox(tenant)).filter((evento) => evento.aggregate_id === paginaId);
  const versionesEnBase = (paginaId: string) =>
    entorno.dataSource.query<Array<{ numero: number; estado: string }>>(
      'SELECT numero, estado FROM cms.version_pagina WHERE pagina_id = $1 ORDER BY numero',
      [paginaId],
    );

  beforeAll(async () => {
    entorno = await crearEntornoCms();
    tenant = await entorno.tenant('a5', { PSI: 'ACTIVA' });
    sitio = (await entorno.en(tenant, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo: 'PSI', subdominio: 'consultorio-84' }))).id;
    portadaInicial = await crear('inicio', 'Inicio');
  }, 120_000);

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    entorno.auditados.length = 0;
  });

  describe('PublicarPagina', () => {
    it('TR-CA-292: «Nuestros especialistas» queda PUBLICADA en versión 1 con cms.pagina.publicada en el outbox y auditada', async () => {
      const pagina = await crear('especialistas', 'Nuestros especialistas');
      const conBloques = await guardar(pagina, [texto('Psicología clínica y de pareja')]);

      const resultado = await publicar(conBloques);

      expect(resultado).toMatchObject({ estado: 'PUBLICADA', versionPublicada: 1, tieneBorrador: false, publicada: { numero: 1 } });
      expect(await eventosDe(pagina.id)).toEqual([
        {
          event_type: EVENTOS_CMS.paginaPublicada,
          aggregate_id: pagina.id,
          payload: { pagina_id: pagina.id, sitio_id: sitio, producto_codigo: 'PSI', slug: 'especialistas', version: 1, es_portada: false },
        },
      ]);
      expect(entorno.auditados.at(-1)).toMatchObject({
        accion: 'cms.pagina.publicar',
        entidadTipo: 'cms_pagina',
        entidadId: pagina.id,
        antes: { estado: 'BORRADOR' },
        despues: { estado: 'PUBLICADA', version_publicada: 1 },
      });
    });

    it('publicar un borrador nuevo archiva la versión anterior y publica la nueva', async () => {
      const pagina = await publicada('tarifas');

      const segunda = await publicar(await guardar(pagina, [texto('Nuevas tarifas')], 'Tarifas 2027'));

      expect(segunda).toMatchObject({ versionPublicada: 2, titulo: 'Tarifas 2027', publicada: { numero: 2 } });
      expect(await versionesEnBase(pagina.id)).toEqual([
        { numero: 1, estado: 'ARCHIVADA' },
        { numero: 2, estado: 'PUBLICADA' },
      ]);
      expect((await eventosDe(pagina.id)).map((evento) => evento.payload['version'])).toEqual([1, 2]);
    });

    it('publicar otra vez sin borrador responde igual, sin versión, evento ni auditoría nuevos (TR-RNF-008)', async () => {
      const pagina = await publicada('preguntas');
      const eventosAntes = await eventosDe(pagina.id);
      entorno.auditados.length = 0;

      const otraVez = await publicar(pagina);

      expect(otraVez).toMatchObject({ estado: 'PUBLICADA', versionPublicada: 1, version: pagina.version });
      expect(await versionesEnBase(pagina.id)).toEqual([{ numero: 1, estado: 'PUBLICADA' }]);
      expect(await eventosDe(pagina.id)).toEqual(eventosAntes);
      expect(entorno.auditados).toEqual([]);
    });

    it('un borrador sin bloques da PAGINA_SIN_BLOQUES', async () => {
      expect(await errorDe(publicar(await crear('vacia')))).toBe('PAGINA_SIN_BLOQUES');
    });

    it(`tras 22 publicaciones quedan 1 publicada y ${VERSIONES_ARCHIVADAS_MAXIMAS} archivadas`, async () => {
      let pagina = await crear('novedades');
      for (let publicacion = 1; publicacion <= 22; publicacion += 1) pagina = await publicar(await guardar(pagina, [texto(`Edición ${publicacion}`)]));

      const versiones = await versionesEnBase(pagina.id);
      expect(versiones.filter((version) => version.estado === 'PUBLICADA')).toEqual([{ numero: 22, estado: 'PUBLICADA' }]);
      const archivadas = versiones.filter((version) => version.estado === 'ARCHIVADA').map((version) => version.numero);
      expect(archivadas).toEqual(Array.from({ length: VERSIONES_ARCHIVADAS_MAXIMAS }, (_vacio, indice) => indice + 2));
    }, 60_000);
  });

  describe('DespublicarPagina', () => {
    it('deja DESPUBLICADA con cms.pagina.despublicada; repetido no publica nada; publicar de nuevo conserva el número', async () => {
      const pagina = await publicada('talleres');

      const despublicada = await despublicar(pagina);
      expect(despublicada).toMatchObject({ estado: 'DESPUBLICADA', versionPublicada: 1, publicada: { numero: 1 } });
      expect(entorno.auditados.map((entrada) => entrada.accion)).toContain('cms.pagina.despublicar');
      const tras = await eventosDe(pagina.id);
      expect(tras.at(-1)).toEqual({
        event_type: EVENTOS_CMS.paginaDespublicada,
        aggregate_id: pagina.id,
        payload: { pagina_id: pagina.id, sitio_id: sitio, producto_codigo: 'PSI', slug: 'talleres' },
      });

      expect(await despublicar(despublicada)).toMatchObject({ estado: 'DESPUBLICADA', version: despublicada.version });
      expect(await eventosDe(pagina.id)).toEqual(tras);

      const republicada = await publicar(despublicada);
      expect(republicada).toMatchObject({ estado: 'PUBLICADA', versionPublicada: 1 });
      expect(await versionesEnBase(pagina.id)).toEqual([{ numero: 1, estado: 'PUBLICADA' }]);
      expect((await eventosDe(pagina.id)).at(-1)).toMatchObject({ event_type: EVENTOS_CMS.paginaPublicada, payload: { version: 1 } });
    });

    it('una página nunca publicada da PAGINA_NO_PUBLICADA y la portada da PAGINA_ES_PORTADA', async () => {
      expect(await errorDe(despublicar(await crear('sin-publicar')))).toBe('PAGINA_NO_PUBLICADA');
      expect(await errorDe(despublicar(portadaInicial))).toBe('PAGINA_ES_PORTADA');
    });
  });

  describe('MarcarPortada', () => {
    it('una página no publicada da PAGINA_NO_PUBLICADA', async () => {
      expect(await errorDe(marcarPortada(await crear('borrador-portada')))).toBe('PAGINA_NO_PUBLICADA');
    });

    it('TR-CA-294: un bloque plat.sucursales se publica en la nueva portada; queda una sola y sale cms.portada.cambiada', async () => {
      const sucursales = { id: randomUUID(), tipo: 'plat.sucursales', contenido: { titulo: 'Nuestras sedes', mostrar_telefono: true, mostrar_mapa: true } };
      const nueva = await publicada('bienvenida', [sucursales]);

      const portada = await marcarPortada(nueva);

      expect(portada).toMatchObject({ esPortada: true, publicada: { bloques: [sucursales] } });
      const portadas = await entorno.dataSource.query('SELECT id FROM cms.pagina WHERE sitio_id = $1 AND es_portada', [sitio]);
      expect(portadas).toEqual([{ id: nueva.id }]);
      expect((await eventosDe(nueva.id)).at(-1)).toEqual({
        event_type: EVENTOS_CMS.portadaCambiada,
        aggregate_id: nueva.id,
        payload: {
          sitio_id: sitio,
          producto_codigo: 'PSI',
          pagina_id: nueva.id,
          slug: 'bienvenida',
          pagina_anterior_id: portadaInicial.id,
          slug_anterior: 'inicio',
        },
      });
      expect(entorno.auditados.map((entrada) => entrada.accion)).toContain('cms.pagina.marcar_portada');
      expect(await obtener(portadaInicial.id)).toMatchObject({ esPortada: false, version: portadaInicial.version + 1 });

      expect(await marcarPortada(portada)).toMatchObject({ esPortada: true, version: portada.version });
    });
  });

  describe('bloqueo optimista', () => {
    it('publicar, despublicar o marcar portada con una versión vieja da CONFLICTO_VERSION', async () => {
      const pagina = await crear('conflicto');
      const conBloques = await guardar(pagina);

      expect(await errorDe(publicar(pagina))).toBe('CONFLICTO_VERSION');
      const vigente = await publicar(conBloques);
      expect(await errorDe(despublicar(conBloques))).toBe('CONFLICTO_VERSION');
      expect(await errorDe(marcarPortada(conBloques))).toBe('CONFLICTO_VERSION');
      expect(await despublicar(vigente)).toMatchObject({ estado: 'DESPUBLICADA' });
    });
  });
});
