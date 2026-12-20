import { randomUUID } from 'node:crypto';
import { ConsultarPaginas } from '../src/application/consultar-paginas.js';
import { CrearPagina } from '../src/application/crear-pagina.js';
import { DescartarBorrador } from '../src/application/descartar-borrador.js';
import { EliminarPagina } from '../src/application/eliminar-pagina.js';
import { GuardarBorrador, type GuardarBorradorComando } from '../src/application/guardar-borrador.js';
import { CrearSitio } from '../src/application/crear-sitio.js';
import type { DetallePagina } from '../src/application/vista-pagina.js';
import { ANA, crearEntornoCms, type EntornoCms } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

describeConDb('TR-CMS: páginas, borrador y edición sobre PostgreSQL 16 (spec 84)', () => {
  let entorno: EntornoCms;
  let tenantA: string;
  let tenantB: string;
  let sitioRest: string;
  let sitioPsi: string;
  let sitioB: string;

  const errorDe = async (promesa: Promise<unknown>) => promesa.then(() => null, (error: { code?: string }) => error.code);
  const crear = (tenantId: string, sitioId: string, slug: string, titulo = 'Una página') =>
    entorno.en(tenantId, () => new CrearPagina(entorno.dependencias).ejecutar(sitioId, { titulo, slug }));
  const guardar = (tenantId: string, pagina: DetallePagina, cambios: Partial<GuardarBorradorComando> = {}) =>
    entorno.en(tenantId, () =>
      new GuardarBorrador(entorno.dependencias).ejecutar(pagina.id, {
        titulo: pagina.titulo,
        slug: pagina.slug,
        bloques: [texto('Hola')],
        version: pagina.version,
        ...cambios,
      }),
    );
  const obtener = (tenantId: string, paginaId: string) => entorno.en(tenantId, () => new ConsultarPaginas(entorno.dependencias).obtener(paginaId));
  /** Publicar es del paso 5: aquí se hace con el agregado y el repositorio para preparar una página publicada. */
  const publicar = (tenantId: string, paginaId: string) =>
    entorno.en(tenantId, () =>
      entorno.dependencias.unidadDeTrabajo.run(async () => {
        const pagina = await entorno.dependencias.paginas.porId(paginaId);
        if (!pagina) throw new Error('sin página');
        const versionLeida = pagina.version;
        pagina.publicar({ actor: ANA, ahora: new Date() });
        pagina.pullEvents();
        await entorno.dependencias.paginas.actualizar(pagina, versionLeida);
      }),
    );
  const texto = (cuerpo: string) => ({ id: randomUUID(), tipo: 'texto', contenido: { cuerpo } });
  const hero = (archivoId: string) => ({ id: randomUUID(), tipo: 'hero', contenido: { titulo: 'Bienvenidos', imagen: { archivo_id: archivoId, alt: 'Fachada' } } });
  const imagenDe = (tenantId: string, paginaId: string, estado = 'DISPONIBLE') => {
    const archivoId = randomUUID();
    entorno.archivos.set(archivoId, { tenantId, categoria: 'CMS_IMAGEN', entidadTipo: 'CMS_PAGINA', entidadId: paginaId, estado });
    return archivoId;
  };
  const versionesEnBase = async (paginaId: string) =>
    entorno.dataSource.query('SELECT numero, estado, titulo FROM cms.version_pagina WHERE pagina_id = $1 ORDER BY numero', [paginaId]);

  beforeAll(async () => {
    entorno = await crearEntornoCms();
    tenantA = await entorno.tenant('a4', { REST: 'ACTIVA', PSI: 'ACTIVA' });
    tenantB = await entorno.tenant('b4', { REST: 'ACTIVA' });
    const crearSitio = (tenantId: string, productoCodigo: string, subdominio: string) =>
      entorno.en(tenantId, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo, subdominio }));
    sitioRest = (await crearSitio(tenantA, 'REST', 'paginas-a-rest')).id;
    sitioPsi = (await crearSitio(tenantA, 'PSI', 'paginas-a-psi')).id;
    sitioB = (await crearSitio(tenantB, 'REST', 'paginas-b-rest')).id;
  }, 120_000);

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    entorno.auditados.length = 0;
  });

  describe('CrearPagina', () => {
    it('la primera página del sitio nace portada, en borrador, con la versión 1 sin bloques y auditada', async () => {
      const inicio = await crear(tenantA, sitioRest, 'inicio', 'Inicio');

      expect(inicio).toMatchObject({ slug: 'inicio', titulo: 'Inicio', estado: 'BORRADOR', esPortada: true, tieneBorrador: true, version: 1 });
      expect(inicio.borrador).toEqual({ numero: 1, titulo: 'Inicio', bloques: [] });
      expect(entorno.auditados).toEqual([expect.objectContaining({ accion: 'cms.pagina.crear', entidadTipo: 'cms_pagina', entidadId: inicio.id })]);
      expect(await versionesEnBase(inicio.id)).toEqual([{ numero: 1, estado: 'BORRADOR', titulo: 'Inicio' }]);

      const segunda = await crear(tenantA, sitioRest, 'especialistas', 'Nuestros especialistas');
      expect(segunda.esPortada).toBe(false);
    });

    it('TR-CA-293: «contacto» repetido en el sitio da SLUG_EN_USO; en otro sitio se acepta', async () => {
      await crear(tenantA, sitioRest, 'contacto');

      await expect(crear(tenantA, sitioRest, 'contacto')).rejects.toMatchObject({ code: 'SLUG_EN_USO', message: 'El slug ya está en uso en este sitio' });
      expect((await crear(tenantA, sitioPsi, 'contacto')).slug).toBe('contacto');
    });

    it('un slug con mayúsculas, espacios o reservado da SLUG_INVALIDO', async () => {
      for (const slug of ['Contacto', 'nuestro equipo', 'noticias']) expect(await errorDe(crear(tenantA, sitioRest, slug))).toBe('SLUG_INVALIDO');
    });

    it('con 200 páginas en el sitio da LIMITE_PAGINAS', async () => {
      const tenantC = await entorno.tenant('c4', { REST: 'ACTIVA' });
      const sitioC = (await entorno.en(tenantC, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo: 'REST', subdominio: 'paginas-c' }))).id;
      await entorno.dataSource.query(
        `INSERT INTO cms.pagina (id, tenant_id, sitio_id, slug, estado, creado_en, creado_por, actualizado_en, actualizado_por)
         SELECT gen_random_uuid(), $1, $2, 'pagina-' || n, 'BORRADOR', now(), gen_random_uuid(), now(), gen_random_uuid()
           FROM generate_series(1, 199) AS n`,
        [tenantC, sitioC],
      );

      expect((await crear(tenantC, sitioC, 'la-numero-200')).esPortada).toBe(false);
      expect(await errorDe(crear(tenantC, sitioC, 'la-numero-201'))).toBe('LIMITE_PAGINAS');
    });

    it('un sitio de otro tenant da SITIO_NO_ENCONTRADO (TR-RNF-010)', async () => {
      expect(await errorDe(crear(tenantB, sitioRest, 'intrusa'))).toBe('SITIO_NO_ENCONTRADO');
    });
  });

  describe('GuardarBorrador', () => {
    it('guarda título, slug y bloques en el borrador sin crear versión, y acepta un tipo registrado desde fuera de cms', async () => {
      const pagina = await crear(tenantA, sitioRest, 'carta', 'Carta');
      const bloques = [texto('Brasas'), { id: randomUUID(), tipo: 'rest.carta', contenido: { categoria: 'Brasas' } }];

      const guardada = await guardar(tenantA, pagina, { titulo: 'Nuestra carta', slug: 'nuestra-carta', bloques });

      expect(guardada).toMatchObject({ slug: 'nuestra-carta', titulo: 'Nuestra carta', version: 2 });
      expect(guardada.borrador).toEqual({ numero: 1, titulo: 'Nuestra carta', bloques });
      expect(await versionesEnBase(pagina.id)).toEqual([{ numero: 1, estado: 'BORRADOR', titulo: 'Nuestra carta' }]);
      expect(entorno.auditados.map((entrada) => entrada.accion)).toEqual(['cms.pagina.crear']);
    });

    it('un bloque inválido da BLOQUE_INVALIDO con índice y campo, y no guarda nada', async () => {
      const pagina = await crear(tenantA, sitioRest, 'bloque-invalido', 'Bloque inválido');

      await expect(guardar(tenantA, pagina, { titulo: 'Cambiado', bloques: [texto('Bien'), texto('<script>alert(1)</script>')] })).rejects.toMatchObject({
        code: 'BLOQUE_INVALIDO',
        indice: 1,
        campo: 'contenido/cuerpo',
      });
      expect(await obtener(tenantA, pagina.id)).toMatchObject({ titulo: 'Bloque inválido', version: 1, borrador: { bloques: [] } });
    });

    it('con una versión vieja da CONFLICTO_VERSION', async () => {
      const pagina = await crear(tenantA, sitioRest, 'conflicto');
      await guardar(tenantA, pagina);

      expect(await errorDe(guardar(tenantA, pagina))).toBe('CONFLICTO_VERSION');
    });

    it('sobre una página publicada crea un borrador nuevo y la publicada no cambia hasta publicar', async () => {
      const pagina = await crear(tenantA, sitioRest, 'nosotros', 'Nosotros');
      await guardar(tenantA, pagina, { bloques: [texto('Versión 1')] });
      await publicar(tenantA, pagina.id);
      const publicada = await obtener(tenantA, pagina.id);

      const editada = await guardar(tenantA, publicada, { titulo: 'Quiénes somos', bloques: [texto('Versión 2')] });

      expect(editada.borrador).toMatchObject({ numero: 2, titulo: 'Quiénes somos' });
      expect(editada.publicada).toMatchObject({ numero: 1, titulo: 'Nosotros', bloques: [expect.objectContaining({ contenido: { cuerpo: 'Versión 1' } })] });
      expect(await versionesEnBase(pagina.id)).toEqual([
        { numero: 1, estado: 'PUBLICADA', titulo: 'Nosotros' },
        { numero: 2, estado: 'BORRADOR', titulo: 'Quiénes somos' },
      ]);
    });

    it('cambiar el slug de una página que se publicó da SLUG_FIJO', async () => {
      const pagina = await crear(tenantA, sitioRest, 'historia');
      await guardar(tenantA, pagina);
      await publicar(tenantA, pagina.id);

      expect(await errorDe(guardar(tenantA, await obtener(tenantA, pagina.id), { slug: 'nuestra-historia' }))).toBe('SLUG_FIJO');
    });

    it('cambiar el slug a uno usado en el sitio da SLUG_EN_USO', async () => {
      const pagina = await crear(tenantA, sitioRest, 'promociones');

      expect(await errorDe(guardar(tenantA, pagina, { slug: 'inicio' }))).toBe('SLUG_EN_USO');
    });

    it('una imagen de la página DISPONIBLE se guarda y el detalle la trae firmada', async () => {
      const pagina = await crear(tenantA, sitioRest, 'galeria-local');
      const archivoId = imagenDe(tenantA, pagina.id);

      const guardada = await guardar(tenantA, pagina, { bloques: [hero(archivoId)] });

      expect(guardada.imagenes).toEqual([{ archivoId, url: `https://almacen.test/${archivoId}` }]);
      expect(guardada.urlsExpiranEn).toBeInstanceOf(Date);
    });

    it.each([
      ['de otra página', () => imagenDe(tenantA, randomUUID())],
      ['no DISPONIBLE', (paginaId: string) => imagenDe(tenantA, paginaId, 'PENDIENTE_CARGA')],
      ['de otro tenant', (paginaId: string) => imagenDe(tenantB, paginaId)],
      ['inexistente', () => randomUUID()],
    ])('una imagen %s da BLOQUE_INVALIDO', async (_caso, archivo) => {
      const pagina = await crear(tenantA, sitioRest, `imagen-${randomUUID().slice(0, 8)}`);

      await expect(guardar(tenantA, pagina, { bloques: [texto('Antes'), hero(archivo(pagina.id))] })).rejects.toMatchObject({
        code: 'BLOQUE_INVALIDO',
        indice: 1,
      });
    });
  });

  describe('DescartarBorrador', () => {
    it('en una página publicada borra el borrador y deja la publicada intacta', async () => {
      const pagina = await crear(tenantA, sitioRest, 'servicios', 'Servicios');
      await guardar(tenantA, pagina);
      await publicar(tenantA, pagina.id);
      await guardar(tenantA, await obtener(tenantA, pagina.id), { titulo: 'Cambio sin publicar' });

      const descartada = await entorno.en(tenantA, () => new DescartarBorrador(entorno.dependencias).ejecutar(pagina.id));

      expect(descartada).toMatchObject({ borrador: null, titulo: 'Servicios', tieneBorrador: false, publicada: { numero: 1, titulo: 'Servicios' } });
      expect(await versionesEnBase(pagina.id)).toEqual([{ numero: 1, estado: 'PUBLICADA', titulo: 'Servicios' }]);
      expect(await errorDe(entorno.en(tenantA, () => new DescartarBorrador(entorno.dependencias).ejecutar(pagina.id)))).toBe('SIN_BORRADOR');
    });

    it('en una página nunca publicada da PAGINA_NO_PUBLICADA', async () => {
      const pagina = await crear(tenantA, sitioRest, 'sin-publicar');

      expect(await errorDe(entorno.en(tenantA, () => new DescartarBorrador(entorno.dependencias).ejecutar(pagina.id)))).toBe('PAGINA_NO_PUBLICADA');
    });
  });

  describe('EliminarPagina', () => {
    const eliminar = (tenantId: string, paginaId: string) => entorno.en(tenantId, () => new EliminarPagina(entorno.dependencias).ejecutar(paginaId));

    it('una página nunca publicada se elimina con sus versiones y queda auditada', async () => {
      const pagina = await crear(tenantA, sitioRest, 'borrable');
      await guardar(tenantA, pagina);

      await eliminar(tenantA, pagina.id);

      expect(await versionesEnBase(pagina.id)).toEqual([]);
      expect(await errorDe(obtener(tenantA, pagina.id))).toBe('PAGINA_NO_ENCONTRADA');
      expect(entorno.auditados.map((entrada) => [entrada.accion, entrada.entidadId])).toEqual([
        ['cms.pagina.crear', pagina.id],
        ['cms.pagina.eliminar', pagina.id],
      ]);
    });

    it('una página que se publicó da PAGINA_YA_PUBLICADA y la portada da PAGINA_ES_PORTADA', async () => {
      const pagina = await crear(tenantA, sitioRest, 'publicada-no-borrable');
      await guardar(tenantA, pagina);
      await publicar(tenantA, pagina.id);
      const [portada] = await entorno.en(tenantA, () => new ConsultarPaginas(entorno.dependencias).listar(sitioRest));

      expect(await errorDe(eliminar(tenantA, pagina.id))).toBe('PAGINA_YA_PUBLICADA');
      expect(portada).toMatchObject({ slug: 'inicio', esPortada: true });
      expect(await errorDe(eliminar(tenantA, portada?.id ?? ''))).toBe('PAGINA_ES_PORTADA');
    });
  });

  describe('ConsultarPaginas y aislamiento (TR-RNF-010)', () => {
    it('lista las páginas del sitio con la portada primero y el título de la versión de mayor número', async () => {
      const lista = await entorno.en(tenantA, () => new ConsultarPaginas(entorno.dependencias).listar(sitioRest));

      expect(lista[0]).toMatchObject({ slug: 'inicio', esPortada: true });
      expect(lista.find((pagina) => pagina.slug === 'nosotros')).toMatchObject({
        titulo: 'Quiénes somos',
        estado: 'PUBLICADA',
        versionPublicada: 1,
        tieneBorrador: true,
      });
    });

    it('otro tenant no ve ni toca las páginas ni los sitios de A', async () => {
      const deA = await crear(tenantA, sitioRest, 'privada');
      await crear(tenantB, sitioB, 'privada');

      expect(await errorDe(obtener(tenantB, deA.id))).toBe('PAGINA_NO_ENCONTRADA');
      expect(await errorDe(guardar(tenantB, deA))).toBe('PAGINA_NO_ENCONTRADA');
      expect(await errorDe(entorno.en(tenantB, () => new ConsultarPaginas(entorno.dependencias).listar(sitioRest)))).toBe('SITIO_NO_ENCONTRADO');
      expect(await errorDe(entorno.en(tenantB, () => new EliminarPagina(entorno.dependencias).ejecutar(deA.id)))).toBe('PAGINA_NO_ENCONTRADA');
      const listaB = await entorno.en(tenantB, () => new ConsultarPaginas(entorno.dependencias).listar(sitioB));
      expect(listaB.map((pagina) => pagina.slug)).toEqual(['privada']);
    });
  });
});
