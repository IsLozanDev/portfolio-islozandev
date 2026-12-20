import { randomUUID } from 'node:crypto';
import { CambiarMarco } from '../src/application/cambiar-marco.js';
import { ConsultarPaginasEnlazables } from '../src/application/consultar-paginas-enlazables.js';
import { ConsultarSitios } from '../src/application/consultar-sitios.js';
import { CrearPagina } from '../src/application/crear-pagina.js';
import { CrearSitio } from '../src/application/crear-sitio.js';
import { GuardarBorrador } from '../src/application/guardar-borrador.js';
import { ListarSitiosDePaginas } from '../src/application/listar-sitios-de-paginas.js';
import { PublicarPagina } from '../src/application/publicacion-paginas.js';
import type { DetallePagina } from '../src/application/vista-pagina.js';
import type { VistaSitio } from '../src/application/vista-sitio.js';
import { EVENTOS_CMS } from '../src/domain/eventos-cms.js';
import { crearEntornoCms, type EntornoCms } from './support/entorno.js';
import { describeConDb } from './support/temp-db.js';

describeConDb('TR-CMS: marco del sitio sobre PostgreSQL 16 (spec 84d)', () => {
  let entorno: EntornoCms;
  let tenantA: string;
  let tenantB: string;
  let sitioRest: VistaSitio;
  let sitioPsi: VistaSitio;
  let portada: DetallePagina;
  let eventos: DetallePagina;
  let paginaPsi: DetallePagina;

  const errorDe = async (promesa: Promise<unknown>) => promesa.then(() => null, (error: { code?: string }) => error.code);
  const texto = (cuerpo: string, ancla?: string) => ({ id: randomUUID(), tipo: 'texto', contenido: { cuerpo }, ...(ancla ? { ancla } : {}) });
  const enA = <T>(accion: () => Promise<T>) => entorno.en(tenantA, accion);
  const crearPagina = (sitioId: string, slug: string, titulo: string) => enA(() => new CrearPagina(entorno.dependencias).ejecutar(sitioId, { titulo, slug }));
  const guardar = (pagina: DetallePagina, bloques: unknown[]) =>
    enA(() => new GuardarBorrador(entorno.dependencias).ejecutar(pagina.id, { titulo: pagina.titulo, slug: pagina.slug, bloques, version: pagina.version }));
  const publicar = (pagina: DetallePagina) => enA(() => new PublicarPagina(entorno.dependencias).ejecutar(pagina.id, pagina.version));
  const obtenerSitio = (sitioId: string) => enA(() => new ConsultarSitios(entorno.dependencias).obtener(sitioId));
  const cambiarMarco = async (marco: unknown, sitioId = sitioRest.id) => {
    const { version } = await obtenerSitio(sitioId);
    return enA(() => new CambiarMarco(entorno.dependencias).ejecutar(sitioId, { marco, version }));
  };

  beforeAll(async () => {
    entorno = await crearEntornoCms();
    tenantA = await entorno.tenant('a84d', { REST: 'ACTIVA', PSI: 'ACTIVA' });
    tenantB = await entorno.tenant('b84d', { REST: 'ACTIVA' });
    const crearSitio = (tenantId: string, productoCodigo: string, subdominio: string) =>
      entorno.en(tenantId, () => new CrearSitio(entorno.dependencias).ejecutar({ productoCodigo, subdominio }));
    sitioRest = await crearSitio(tenantA, 'REST', 'marco-a-rest');
    sitioPsi = await crearSitio(tenantA, 'PSI', 'marco-a-psi');
    await crearSitio(tenantB, 'REST', 'marco-b-rest');

    // Portada publicada con «carta» y «locales»; después un borrador que suma «contacto». «eventos» nunca publicada.
    portada = await crearPagina(sitioRest.id, 'inicio', 'Inicio');
    portada = await publicar(await guardar(portada, [texto('Nuestra carta', 'carta'), texto('Locales', 'locales')]));
    portada = await guardar(portada, [texto('Nuestra carta', 'carta'), texto('Locales', 'locales'), texto('Escríbanos', 'contacto')]);
    eventos = await crearPagina(sitioRest.id, 'eventos', 'Eventos');
    paginaPsi = await crearPagina(sitioPsi.id, 'inicio', 'Consultorio');
  }, 120_000);

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    entorno.auditados.length = 0;
  });

  it('un sitio creado antes del marco tiene {} en la base y la vista lo trae sin navegación ni enlaces legales', async () => {
    const [{ marco }] = await entorno.dataSource.query('SELECT marco FROM cms.sitio WHERE id = $1', [sitioRest.id]);
    expect(marco).toEqual({});
    expect((await obtenerSitio(sitioRest.id)).marco).toEqual({ navegacion: [], legales: {} });
  });

  it('solo con nombre guarda, publica cms.marco.actualizado solo con ids y audita antes y después en la misma transacción', async () => {
    const outboxAntes = await entorno.outbox(tenantA);
    const vista = await cambiarMarco({ nombre: 'Pollería Don Lucho' });

    expect(vista.marco).toEqual({ nombre: 'Pollería Don Lucho', navegacion: [], legales: {} });
    expect((await entorno.outbox(tenantA)).slice(outboxAntes.length)).toEqual([
      { event_type: EVENTOS_CMS.marcoActualizado, aggregate_id: sitioRest.id, payload: { sitio_id: sitioRest.id, producto_codigo: 'REST' } },
    ]);
    expect(entorno.auditados).toEqual([
      expect.objectContaining({
        accion: 'cms.marco.cambiar',
        entidadTipo: 'cms_sitio',
        entidadId: sitioRest.id,
        antes: {},
        despues: { nombre: 'Pollería Don Lucho' },
      }),
    ]);
  });

  it('resuelve la navegación: etiqueta del título, href con ancla y publicada según la versión publicada', async () => {
    const vista = await cambiarMarco({
      nombre: 'Pollería Don Lucho',
      navegacion: [
        { pagina_id: portada.id },
        { pagina_id: portada.id, ancla: 'locales', etiqueta: 'Locales' },
        { pagina_id: portada.id, ancla: 'contacto', etiqueta: 'Contacto' },
        { pagina_id: eventos.id },
      ],
      legales: { libro_reclamaciones: { url: 'https://reclamos.donlucho.pe' }, terminos: { pagina_id: eventos.id } },
    });

    expect(vista.marco.navegacion).toEqual([
      { pagina_id: portada.id, ancla: null, etiqueta: 'Inicio', ruta: '/', href: '/', publicada: true },
      { pagina_id: portada.id, ancla: 'locales', etiqueta: 'Locales', ruta: '/', href: '/#locales', publicada: true },
      // «contacto» solo está en el borrador de la portada: se guarda, pero no se muestra hasta publicarla.
      { pagina_id: portada.id, ancla: 'contacto', etiqueta: 'Contacto', ruta: '/', href: '/#contacto', publicada: false },
      // Una página en borrador se puede elegir; no se muestra hasta publicarla.
      { pagina_id: eventos.id, ancla: null, etiqueta: 'Eventos', ruta: '/eventos', href: '/eventos', publicada: false },
    ]);
    expect(vista.marco.legales).toEqual({
      libro_reclamaciones: { pagina_id: null, url: 'https://reclamos.donlucho.pe', href: 'https://reclamos.donlucho.pe', publicada: true },
      terminos: { pagina_id: eventos.id, url: null, href: '/eventos', publicada: false },
    });
  });

  it('el listado de sitios del editor de páginas trae el mismo marco resuelto', async () => {
    const [sitio] = (await enA(() => new ListarSitiosDePaginas(entorno.dependencias).ejecutar())).filter((uno) => uno.id === sitioRest.id);
    expect(sitio?.marco).toEqual((await obtenerSitio(sitioRest.id)).marco);
  });

  it('una página de otro sitio en la navegación o en un enlace legal da MARCO_INVALIDO y no guarda', async () => {
    const antes = await obtenerSitio(sitioRest.id);
    expect(await errorDe(cambiarMarco({ nombre: 'X', navegacion: [{ pagina_id: paginaPsi.id }] }))).toBe('MARCO_INVALIDO');
    expect(await errorDe(cambiarMarco({ nombre: 'X', legales: { privacidad: { pagina_id: paginaPsi.id } } }))).toBe('MARCO_INVALIDO');
    expect(await obtenerSitio(sitioRest.id)).toMatchObject({ version: antes.version, marco: antes.marco });
    expect(entorno.auditados).toEqual([]);
  });

  it('un ancla que la página no tiene en su contenido actual da MARCO_INVALIDO', async () => {
    expect(await errorDe(cambiarMarco({ nombre: 'X', navegacion: [{ pagina_id: portada.id, ancla: 'galeria', etiqueta: 'Galería' }] }))).toBe(
      'MARCO_INVALIDO',
    );
  });

  it('un enlace con ancla y sin etiqueta, o un WhatsApp que no empieza en 9, da MARCO_INVALIDO antes de abrir la transacción', async () => {
    expect(await errorDe(cambiarMarco({ nombre: 'X', navegacion: [{ pagina_id: portada.id, ancla: 'carta' }] }))).toBe('MARCO_INVALIDO');
    expect(await errorDe(cambiarMarco({ nombre: 'X', contacto: { whatsapp: '812345678' } }))).toBe('MARCO_INVALIDO');
  });

  it('con una versión vieja da CONFLICTO_VERSION', async () => {
    const { version } = await obtenerSitio(sitioRest.id);
    const cambiar = () => enA(() => new CambiarMarco(entorno.dependencias).ejecutar(sitioRest.id, { marco: { nombre: 'X' }, version: version - 1 }));
    expect(await errorDe(cambiar())).toBe('CONFLICTO_VERSION');
  });

  it('el sitio de otro tenant da SITIO_NO_ENCONTRADO (TR-RNF-010)', async () => {
    expect(await errorDe(entorno.en(tenantB, () => new CambiarMarco(entorno.dependencias).ejecutar(sitioRest.id, { marco: { nombre: 'X' }, version: 1 })))).toBe(
      'SITIO_NO_ENCONTRADO',
    );
    expect(await errorDe(entorno.en(tenantB, () => new ConsultarPaginasEnlazables(entorno.dependencias).ejecutar(sitioRest.id)))).toBe(
      'SITIO_NO_ENCONTRADO',
    );
  });

  it('las páginas enlazables traen las anclas del contenido actual, con el tipo y el título del bloque', async () => {
    const heroConAncla = { id: randomUUID(), tipo: 'hero', contenido: { titulo: 'Bienvenidos' }, ancla: 'inicio' };
    eventos = await guardar(eventos, [heroConAncla]);
    const enlazables = await enA(() => new ConsultarPaginasEnlazables(entorno.dependencias).ejecutar(sitioRest.id));

    expect(enlazables).toEqual([
      {
        id: portada.id,
        titulo: 'Inicio',
        slug: 'inicio',
        estado: 'PUBLICADA',
        anclas: [
          { ancla: 'carta', tipo: 'texto', titulo: null },
          { ancla: 'locales', tipo: 'texto', titulo: null },
          { ancla: 'contacto', tipo: 'texto', titulo: null },
        ],
      },
      { id: eventos.id, titulo: 'Eventos', slug: 'eventos', estado: 'BORRADOR', anclas: [{ ancla: 'inicio', tipo: 'hero', titulo: 'Bienvenidos' }] },
    ]);
  });
});
