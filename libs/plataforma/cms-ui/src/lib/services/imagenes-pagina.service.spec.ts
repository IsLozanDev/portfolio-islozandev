import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import { IMAGEN_ID, PAGINA_ID, paginaDetalleDePrueba, respuestaDetallePagina, URL_IMAGEN } from '../../testing/pagina-de-prueba';
import { ANTICIPO_RENOVACION_MS, ImagenesPaginaService } from './imagenes-pagina.service';

const NUEVA_ID = '0193f3a0-0000-7000-8000-000000000a02';
const VENCE_EN_MS = 300_000;

describe('ImagenesPaginaService (spec 84b)', () => {
  let imagenes: ImagenesPaginaService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    TestBed.configureTestingModule({ providers: [ImagenesPaginaService] });
    http = prepararHttpDePrueba();
    imagenes = TestBed.inject(ImagenesPaginaService);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('parte de las URL del detalle y suma la de un archivo recién subido', async () => {
    imagenes.cargar(paginaDetalleDePrueba({ imagenes: [{ archivo_id: IMAGEN_ID, url: URL_IMAGEN }] }));
    const registro = imagenes.registrar(NUEVA_ID);
    http.expectOne((pedido) => pedido.url === `${API_URL}/archivos/${NUEVA_ID}/descarga`).flush({ url: 'https://archivos.test/nueva.webp', expira_en: null });
    await registro;
    expect(imagenes.urls()).toEqual({ [IMAGEN_ID]: URL_IMAGEN, [NUEVA_ID]: 'https://archivos.test/nueva.webp' });
  });

  it('vuelve a pedir el detalle antes de que venzan las URL', async () => {
    const venceEn = new Date(Date.now() + VENCE_EN_MS).toISOString();
    imagenes.cargar(paginaDetalleDePrueba({ imagenes: [{ archivo_id: IMAGEN_ID, url: URL_IMAGEN }], urls_expiran_en: venceEn }));

    await vi.advanceTimersByTimeAsync(VENCE_EN_MS - ANTICIPO_RENOVACION_MS);
    http.expectOne(`${API_URL}/cms/paginas/${PAGINA_ID}`).flush(respuestaDetallePagina({ imagenes: [{ archivo_id: IMAGEN_ID, url: 'https://archivos.test/renovada.webp' }] }));
    await vi.advanceTimersByTimeAsync(0);

    expect(imagenes.urls()[IMAGEN_ID]).toBe('https://archivos.test/renovada.webp');
  });
});
