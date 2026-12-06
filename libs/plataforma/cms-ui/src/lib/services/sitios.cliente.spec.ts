import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import {
  DOMINIO_PROPIO_ID,
  SITIO_ID,
  dominioPropioDePrueba,
  respuestaDominioPropio,
  respuestaSitio,
  sitioDePrueba,
} from '../../testing/sitio-de-prueba';
import { ErrorCms } from '../models/error-cms';
import { SitiosCliente } from './sitios.cliente';

const URL_SITIOS = `${API_URL}/cms/sitios`;
const URL_SITIO = `${URL_SITIOS}/${SITIO_ID}`;
const URL_DOMINIO = `${URL_SITIO}/dominios/${DOMINIO_PROPIO_ID}`;

describe('SitiosCliente', () => {
  let cliente: SitiosCliente;
  let http: HttpTestingController;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(SitiosCliente);
  });

  afterEach(() => http.verify());

  it('listar y obtener mapean el sitio a camelCase', async () => {
    const lista = cliente.listar();
    http.expectOne({ method: 'GET', url: URL_SITIOS }).flush([respuestaSitio()]);
    expect(await lista).toEqual([sitioDePrueba()]);

    const uno = cliente.obtener(SITIO_ID);
    http.expectOne({ method: 'GET', url: URL_SITIO }).flush(respuestaSitio());
    expect(await uno).toEqual(sitioDePrueba());
  });

  it('obtener: 404 sale como ErrorCms con su texto', async () => {
    const uno = cliente.obtener(SITIO_ID);
    http.expectOne(URL_SITIO).flush({ codigo: 'SITIO_NO_ENCONTRADO', mensaje: 'x' }, { status: 404, statusText: 'Not Found' });
    const error = await uno.catch((motivo: unknown) => motivo);
    expect(error).toBeInstanceOf(ErrorCms);
    expect(error).toMatchObject({ codigo: 'SITIO_NO_ENCONTRADO', estado: 404, message: 'El sitio no existe.' });
  });

  it('disponibilidad manda el subdominio en la consulta; motivo ausente → null', async () => {
    const libre = firstValueFrom(cliente.observarDisponibilidad('donlucho'));
    http.expectOne({ method: 'GET', url: `${URL_SITIOS}/disponibilidad?subdominio=donlucho` }).flush({ disponible: true });
    expect(await libre).toEqual({ disponible: true, motivo: null });

    const ocupado = firstValueFrom(cliente.observarDisponibilidad('donlucho'));
    http.expectOne(`${URL_SITIOS}/disponibilidad?subdominio=donlucho`).flush({ disponible: false, motivo: 'EN_USO' });
    expect(await ocupado).toEqual({ disponible: false, motivo: 'EN_USO' });
  });

  it('productosConSitio mapea el producto y su dominio base', async () => {
    const productos = cliente.productosConSitio();
    http.expectOne({ method: 'GET', url: `${API_URL}/cms/productos-con-sitio` }).flush([{ producto_codigo: 'REST', producto_nombre: 'SazónPOS', dominio_base: 'sazonpos.pe' }]);
    expect(await productos).toEqual([{ productoCodigo: 'REST', productoNombre: 'SazónPOS', dominioBase: 'sazonpos.pe' }]);
  });

  it('crear hace POST con producto y subdominio; 409 SUBDOMINIO_NO_DISPONIBLE con su texto', async () => {
    const carga = { producto_codigo: 'REST', subdominio: 'donlucho' };
    const creado = cliente.crear(carga);
    const peticion = http.expectOne({ method: 'POST', url: URL_SITIOS });
    expect(peticion.request.body).toEqual(carga);
    peticion.flush(respuestaSitio());
    expect((await creado).id).toBe(SITIO_ID);

    const ocupado = cliente.crear(carga);
    http.expectOne(URL_SITIOS).flush({ codigo: 'SUBDOMINIO_NO_DISPONIBLE', mensaje: 'x' }, { status: 409, statusText: 'Conflict' });
    await expect(ocupado).rejects.toMatchObject({ codigo: 'SUBDOMINIO_NO_DISPONIBLE', message: 'El subdominio no está disponible.' });
  });

  it('cambiarMarca hace PUT con la versión y devuelve el sitio con las advertencias', async () => {
    const carga = {
      logo_archivo_id: null,
      favicon_archivo_id: null,
      color_primario: '#f5a623',
      color_secundario: '#065f46',
      tipografia: 'Roboto',
      version: 2,
    };
    const advertencia = { codigo: 'CONTRASTE_INSUFICIENTE', campo: 'color_primario', color: '#f5a623', contraste: 2.03 };
    const cambiada = cliente.cambiarMarca(SITIO_ID, carga);
    const peticion = http.expectOne({ method: 'PUT', url: `${URL_SITIO}/marca` });
    expect(peticion.request.body).toEqual(carga);
    peticion.flush({ sitio: respuestaSitio({ version: 3 }), advertencias: [advertencia] });

    const resultado = await cambiada;
    expect(resultado.sitio.version).toBe(3);
    expect(resultado.advertencias).toEqual([advertencia]);
  });

  it('registrar, verificar y retirar el dominio propio', async () => {
    const registrado = cliente.registrarDominio(SITIO_ID, 'www.polleriadonlucho.pe');
    const registro = http.expectOne({ method: 'POST', url: `${URL_SITIO}/dominios` });
    expect(registro.request.body).toEqual({ host: 'www.polleriadonlucho.pe' });
    registro.flush(respuestaDominioPropio());
    expect(await registrado).toEqual(dominioPropioDePrueba());

    const verificado = cliente.verificarDominio(SITIO_ID, DOMINIO_PROPIO_ID);
    http.expectOne({ method: 'POST', url: `${URL_DOMINIO}/verificar` }).flush(respuestaDominioPropio({ ultima_verificacion_en: '2026-12-05T16:00:00.000Z' }));
    expect((await verificado).ultimaVerificacionEn).toBe('2026-12-05T16:00:00.000Z');

    const retirado = cliente.retirarDominio(SITIO_ID, DOMINIO_PROPIO_ID);
    http.expectOne({ method: 'POST', url: `${URL_DOMINIO}/retirar` }).flush(respuestaDominioPropio({ estado: 'RETIRADO' }));
    expect((await retirado).estado).toBe('RETIRADO');
  });

  it('un error sin cuerpo de la API sale con el texto genérico', async () => {
    const lista = cliente.listar();
    http.expectOne(URL_SITIOS).flush(null, { status: 500, statusText: 'Server Error' });
    await expect(lista).rejects.toMatchObject({ codigo: 'DESCONOCIDO', estado: 500, message: 'No se pudo completar la operación. Intente de nuevo.' });
  });
});
