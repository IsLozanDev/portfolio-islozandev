import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import {
  bloqueTextoDePrueba,
  IMAGEN_ID,
  PAGINA_ID,
  respuestaDetallePagina,
  respuestaResumenPagina,
  respuestaSitioDePaginas,
  TIPO_SUCURSALES,
  URL_IMAGEN,
} from '../../testing/pagina-de-prueba';
import { SITIO_ID } from '../../testing/sitio-de-prueba';
import { ErrorCms } from '../models/error-cms';
import { PaginasCliente } from './paginas.cliente';

const URL_CMS = `${API_URL}/cms`;
const URL_PAGINAS_SITIO = `${URL_CMS}/sitios/${SITIO_ID}/paginas`;
const URL_PAGINA = `${URL_CMS}/paginas/${PAGINA_ID}`;

describe('PaginasCliente (spec 84b)', () => {
  let cliente: PaginasCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(PaginasCliente);
  });

  afterEach(() => http.verify());

  it('listarSitios mapea la marca y trae el marco para la vista previa', async () => {
    const sitios = cliente.listarSitios();
    http.expectOne({ method: 'GET', url: `${URL_CMS}/sitios-de-paginas` }).flush([respuestaSitioDePaginas()]);
    expect(await sitios).toEqual([
      {
        id: SITIO_ID,
        productoCodigo: 'SAZ',
        productoNombre: 'SazónPOS',
        host: 'donlucho.sazonpos.pe',
        marca: { colorPrimario: '#a63a12', colorSecundario: '#2b2118', tipografia: 'Poppins', logoUrl: null },
        marco: { navegacion: [], legales: {} },
      },
    ]);
  });

  it('tiposBloque devuelve los tipos tal cual', async () => {
    const tipos = cliente.tiposBloque();
    http.expectOne({ method: 'GET', url: `${URL_CMS}/tipos-bloque` }).flush([TIPO_SUCURSALES]);
    expect(await tipos).toEqual([TIPO_SUCURSALES]);
  });

  it('listar mapea el resumen a camelCase', async () => {
    const paginas = cliente.listar(SITIO_ID);
    http.expectOne({ method: 'GET', url: URL_PAGINAS_SITIO }).flush([respuestaResumenPagina()]);
    const [pagina] = await paginas;
    expect(pagina).toMatchObject({ id: PAGINA_ID, esPortada: false, versionPublicada: null, tieneBorrador: true, version: 1 });
  });

  it('obtener convierte las imágenes en un mapa archivo → URL', async () => {
    const detalle = cliente.obtener(PAGINA_ID);
    http
      .expectOne({ method: 'GET', url: URL_PAGINA })
      .flush(respuestaDetallePagina({ imagenes: [{ archivo_id: IMAGEN_ID, url: URL_IMAGEN }], urls_expiran_en: '2026-12-18T15:05:00.000Z' }));
    const pagina = await detalle;
    expect(pagina.imagenes).toEqual({ [IMAGEN_ID]: URL_IMAGEN });
    expect(pagina.urlsExpiranEn).toBe('2026-12-18T15:05:00.000Z');
    expect(pagina.borrador?.bloques).toEqual([bloqueTextoDePrueba()]);
  });

  it('crear y guardarBorrador mandan su carga', async () => {
    const creada = cliente.crear(SITIO_ID, { titulo: 'Especialistas', slug: 'especialistas' });
    const crear = http.expectOne({ method: 'POST', url: URL_PAGINAS_SITIO });
    expect(crear.request.body).toEqual({ titulo: 'Especialistas', slug: 'especialistas' });
    crear.flush(respuestaDetallePagina());
    await creada;

    const carga = { titulo: 'Especialistas', slug: 'especialistas', bloques: [bloqueTextoDePrueba()], version: 1 };
    const guardada = cliente.guardarBorrador(PAGINA_ID, carga);
    const guardar = http.expectOne({ method: 'PUT', url: `${URL_PAGINA}/borrador` });
    expect(guardar.request.body).toEqual(carga);
    guardar.flush(respuestaDetallePagina());
    await guardada;
  });

  it.each([
    ['publicar', 'publicar'],
    ['despublicar', 'despublicar'],
    ['marcarPortada', 'portada'],
  ] as const)('%s manda la versión leída', async (metodo, ruta) => {
    const respuesta = cliente[metodo](PAGINA_ID, 4);
    const peticion = http.expectOne({ method: 'POST', url: `${URL_PAGINA}/${ruta}` });
    expect(peticion.request.body).toEqual({ version: 4 });
    peticion.flush(respuestaDetallePagina());
    await respuesta;
  });

  it('descartarBorrador y eliminar usan DELETE', async () => {
    const descartada = cliente.descartarBorrador(PAGINA_ID);
    http.expectOne({ method: 'DELETE', url: `${URL_PAGINA}/borrador` }).flush(respuestaDetallePagina());
    await descartada;

    const eliminada = cliente.eliminar(PAGINA_ID);
    http.expectOne({ method: 'DELETE', url: URL_PAGINA }).flush(null, { status: 204, statusText: 'No Content' });
    await eliminada;
  });

  it('SLUG_EN_USO sale con su texto en español', async () => {
    const creada = cliente.crear(SITIO_ID, { titulo: 'Contacto', slug: 'contacto' });
    http.expectOne(URL_PAGINAS_SITIO).flush({ codigo: 'SLUG_EN_USO', mensaje: 'x' }, { status: 409, statusText: 'Conflict' });
    await expect(creada).rejects.toMatchObject({ codigo: 'SLUG_EN_USO', message: 'El slug ya está en uso en este sitio' });
  });

  it('BLOQUE_INVALIDO trae el índice, el campo y el mensaje de la API', async () => {
    const guardada = cliente.guardarBorrador(PAGINA_ID, { titulo: 'X', slug: 'x', bloques: [], version: 1 });
    http
      .expectOne(`${URL_PAGINA}/borrador`)
      .flush(
        { codigo: 'BLOQUE_INVALIDO', mensaje: 'Bloque 2, contenido/titulo: muy largo', indice: 1, campo: 'contenido/titulo' },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    const error = await guardada.catch((motivo: unknown) => motivo);
    expect(error).toBeInstanceOf(ErrorCms);
    expect((error as ErrorCms).detalle).toEqual({ mensajeApi: 'Bloque 2, contenido/titulo: muy largo', indice: 1, campo: 'contenido/titulo' });
  });
});
