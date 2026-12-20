import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { vi } from 'vitest';
import { usarArchivoCargaDoble } from '../../../testing/archivo-carga-doble';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import {
  marcoDePrueba,
  paginasEnlazablesDePrueba,
  respuestaDominioPropio,
  respuestaSitio,
  respuestaSubdominio,
  SITIO_ID,
} from '../../../testing/sitio-de-prueba';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import type { SitioRespuesta } from '../../models/sitio';
import { SitioDetallePage } from './sitio-detalle.page';

const URL_SITIO = `${API_URL}/cms/sitios/${SITIO_ID}`;

describe('SitioDetallePage (specs 83b y 84d)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let sesion: DobleSesion;

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const expandida = (seccion: string) => buscar(`[data-seccion="${seccion}"] .disparador`)?.getAttribute('aria-expanded');

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await harness.fixture.whenStable();
  }

  async function abrir(respuesta: SitioRespuesta | null): Promise<void> {
    usarArchivoCargaDoble();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'admin/sitio/:sitioId', component: SitioDetallePage }]),
        { provide: SesionService, useValue: sesion },
        { provide: AvisosService, useValue: { toast: vi.fn(), confirmarDestructiva: vi.fn() } },
        { provide: PanelLateralService, useValue: { abrir: vi.fn() } },
      ],
    });
    http = prepararHttpDePrueba();
    harness = await RouterTestingHarness.create(`/admin/sitio/${SITIO_ID}`);
    await estable();
    const pedido = http.expectOne({ method: 'GET', url: URL_SITIO });
    if (respuesta) pedido.flush(respuesta);
    else pedido.flush({ codigo: 'SITIO_NO_ENCONTRADO' }, { status: 404, statusText: 'Not Found' });
    await estable();
    if (respuesta) http.expectOne({ method: 'GET', url: `${URL_SITIO}/paginas-enlazables` }).flush(paginasEnlazablesDePrueba());
    await estable();
  }

  const pendiente = () => respuestaSitio({ dominios: [respuestaSubdominio(), respuestaDominioPropio()] });

  beforeEach(() => {
    sesion = new DobleSesion().conPermisos(PERMISOS_CMS_UI.consultar, PERMISOS_CMS_UI.configurar);
  });

  afterEach(() => http.verify());

  it('encabezado con el producto y el subdominio', async () => {
    await abrir(respuestaSitio());
    expect(texto('h1')).toBe('Sitio de SazónPOS');
    expect(texto('header p')).toBe('donlucho.sazonpos.pe');
    expect(buscar('[data-solo-lectura]')).toBeNull();
  });

  it('con el dominio propio pendiente de DNS expande «Direcciones»', async () => {
    await abrir(pendiente());
    expect(expandida('direcciones')).toBe('true');
  });

  it('con el dominio pendiente «Marca» queda contraída con su resumen', async () => {
    await abrir(pendiente());
    expect(expandida('marca')).toBe('false');
    expect(texto('[data-seccion="marca"] .resumen')).toBe('Roboto · primario #047857 · sin logo');
  });

  it('sin dominio pendiente expande «Marca» y «Direcciones» queda contraída con su resumen', async () => {
    await abrir(respuestaSitio({ dominios: [respuestaSubdominio(), respuestaDominioPropio({ estado: 'ACTIVO' })] }));
    expect(expandida('marca')).toBe('true');
    expect(expandida('direcciones')).toBe('false');
    expect(texto('[data-seccion="direcciones"] .resumen')).toBe('donlucho.sazonpos.pe · www.polleriadonlucho.pe activo');
  });

  it('un primario guardado con poco contraste marca «Contraste bajo» en la cabecera de «Marca»', async () => {
    const marcaClara = { ...respuestaSitio().marca, color_primario: '#f5a623' };
    await abrir(respuestaSitio({ marca: marcaClara }));
    expect(texto('[data-seccion="marca"] [data-chip="contraste-bajo"]')).toBe('Contraste bajo');
  });

  it('con un color editado sin guardar avisa al salir (cambiosSinGuardarGuard)', async () => {
    await abrir(respuestaSitio());
    const pagina = harness.routeDebugElement?.componentInstance as SitioDetallePage;
    expect(pagina.tieneCambiosSinGuardar()).toBe(false);

    const campo = buscar('[data-campo="colorPrimario"]') as HTMLInputElement;
    campo.value = '#123456';
    campo.dispatchEvent(new Event('input'));
    await estable();
    expect(pagina.tieneCambiosSinGuardar()).toBe(true);
  });

  it('tras una acción de dominio vuelve a leer el sitio y conserva la sección abierta', async () => {
    await abrir(pendiente());
    (buscar('[data-accion="verificar"]') as HTMLButtonElement).click();
    await estable();
    http.expectOne(`${URL_SITIO}/dominios/${respuestaDominioPropio().id}/verificar`).flush(respuestaDominioPropio({ ultima_verificacion_en: '2026-12-06T15:00:00.000Z' }));
    await estable();

    http.expectOne({ method: 'GET', url: URL_SITIO }).flush(
      respuestaSitio({ dominios: [respuestaSubdominio(), respuestaDominioPropio({ ultima_verificacion_en: '2026-12-06T15:00:00.000Z' })] }),
    );
    await estable();
    expect(texto('[data-datos-dominio]')).toContain('06/12/26, 10:00');
    expect(expandida('direcciones')).toBe('true');
  });

  it('sin plat.sitio.configurar avisa que es solo lectura', async () => {
    sesion.conPermisos(PERMISOS_CMS_UI.consultar);
    await abrir(pendiente());
    expect(texto('[data-solo-lectura]')).toContain('solo lectura');
    expect(buscar('[data-acciones-dominio]')).toBeNull();
  });

  describe('«Cabecera y pie» (spec 84d)', () => {
    it('en un sitio nuevo queda contraída con «Sin configurar» y sin chip', async () => {
      await abrir(respuestaSitio());
      expect(expandida('marco')).toBe('false');
      expect(texto('[data-seccion="marco"] .resumen')).toBe('Sin configurar');
      expect(buscar('[data-chip="sin-libro"]')).toBeNull();
    });

    it('configurada muestra su resumen; sin libro de reclamaciones, el chip de advertencia', async () => {
      await abrir(respuestaSitio({ marco: marcoDePrueba() }));
      expect(texto('[data-seccion="marco"] .resumen')).toBe('Pollería Don Lucho · contacto, horario y 1 red · libro de reclamaciones enlazado');
      expect(buscar('[data-chip="sin-libro"]')).toBeNull();
    });

    it('configurada y sin libro de reclamaciones marca «Sin libro de reclamaciones» en la cabecera', async () => {
      await abrir(respuestaSitio({ marco: marcoDePrueba({ legales: {} }) }));
      expect(texto('[data-seccion="marco"] [data-chip="sin-libro"]')).toBe('Sin libro de reclamaciones');
    });
  });

  it('SITIO_NO_ENCONTRADO se muestra con su mensaje', async () => {
    await abrir(null);
    expect(texto('[data-error="carga"]')).toBe('El sitio no existe.');
  });
});
