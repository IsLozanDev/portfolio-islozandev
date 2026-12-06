import type { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { respuestaDominioPropio, respuestaSitio, respuestaSubdominio, sitioDePrueba, SITIO_ID } from '../../../testing/sitio-de-prueba';
import { PanelCrearSitioComponent } from '../../components/panel-crear-sitio/panel-crear-sitio.component';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import type { ProductoConSitioRespuesta, Sitio, SitioRespuesta } from '../../models/sitio';
import { SitiosListaPage } from './sitios-lista.page';

const URL_SITIOS = `${API_URL}/cms/sitios`;
const URL_PRODUCTOS = `${API_URL}/cms/productos-con-sitio`;
const SAZONPOS: ProductoConSitioRespuesta = { producto_codigo: 'REST', producto_nombre: 'SazónPOS', dominio_base: 'sazonpos.pe' };
const PSICOAGENDA: ProductoConSitioRespuesta = { producto_codigo: 'PSI', producto_nombre: 'PsicoAgenda', dominio_base: 'psicoagenda.pe' };
const SITIO_PSI_ID = '0193f3a0-0000-7000-8000-000000000502';

@Component({ selector: 'vit-destino-sitios', template: '' })
class Destino {}

describe('SitiosListaPage (spec 83b)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let sesion: DobleSesion;
  let panel: { abrir: ReturnType<typeof vi.fn> };
  let avisos: { toast: ReturnType<typeof vi.fn> };

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const buscar = (selector: string) => elemento()?.querySelector(selector) ?? null;
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const filas = () => [...elemento().querySelectorAll('tr[mat-row]')] as HTMLElement[];
  const url = () => TestBed.inject(Router).url;

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await harness.fixture.whenStable();
  }

  async function abrir(sitios: SitioRespuesta[], productos: ProductoConSitioRespuesta[]): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/sitio', component: SitiosListaPage },
          { path: '**', component: Destino },
        ]),
        { provide: SesionService, useValue: sesion },
        { provide: PanelLateralService, useValue: panel },
        { provide: AvisosService, useValue: avisos },
      ],
    });
    http = prepararHttpDePrueba();
    harness = await RouterTestingHarness.create('/admin/sitio');
    await estable();
    const pedidos: [TestRequest, object][] = [
      [http.expectOne({ method: 'GET', url: URL_SITIOS }), sitios],
      [http.expectOne({ method: 'GET', url: URL_PRODUCTOS }), productos],
    ];
    for (const [pedido, cuerpo] of pedidos) pedido.flush(cuerpo);
    await estable();
  }

  beforeEach(() => {
    sesion = new DobleSesion().conPermisos(PERMISOS_CMS_UI.consultar, PERMISOS_CMS_UI.configurar);
    panel = { abrir: vi.fn() };
    avisos = { toast: vi.fn() };
  });

  afterEach(() => http.verify());

  it('muestra producto, subdominio, dominio propio con su chip y tipografía', async () => {
    const conDominio = respuestaSitio({ dominios: [respuestaSubdominio(), respuestaDominioPropio()] });
    await abrir([conDominio], [PSICOAGENDA]);

    const fila = filas()[0].textContent ?? '';
    for (const esperado of ['SazónPOS', 'donlucho.sazonpos.pe', 'www.polleriadonlucho.pe', 'Pendiente de DNS', 'Roboto']) expect(fila).toContain(esperado);
    expect(buscar('[data-chip="dominio-propio"]')).not.toBeNull();
    expect(buscar('[data-accion="abrir-sitio"]')?.getAttribute('href')).toBe(`/admin/sitio/${SITIO_ID}`);
  });

  it('sin dominio propio la fila dice «Sin dominio propio»', async () => {
    await abrir([respuestaSitio()], [PSICOAGENDA]);
    expect(filas()[0].textContent).toContain('Sin dominio propio');
    expect(buscar('[data-chip="dominio-propio"]')).toBeNull();
  });

  it('sin sitios y con productos disponibles muestra el estado vacío con «Crear sitio»', async () => {
    await abrir([], [SAZONPOS, PSICOAGENDA]);
    expect(texto('[data-vacio="sin-sitios"]')).toContain('Su empresa aún no tiene sitio web');
    expect(texto('[data-vacio="sin-sitios"]')).toContain('Cree el sitio de SazónPOS o de PsicoAgenda.');
    expect(buscar('[data-vacio="sin-sitios"] [data-accion="crear-sitio"]')).not.toBeNull();
  });

  it('sin productos disponibles muestra «Ningún producto contratado incluye sitio web» sin botón', async () => {
    await abrir([], []);
    expect(texto('[data-vacio="sin-productos"]')).toContain('Ningún producto contratado incluye sitio web');
    expect(buscar('[data-accion="crear-sitio"]')).toBeNull();
  });

  it('con un solo sitio y ningún producto disponible abre el detalle directamente, reemplazando la URL', async () => {
    await abrir([respuestaSitio()], []);
    expect(url()).toBe(`/admin/sitio/${SITIO_ID}`);
  });

  it('con un sitio y otro producto disponible se queda en la lista con «Crear sitio» en el encabezado', async () => {
    await abrir([respuestaSitio()], [PSICOAGENDA]);
    expect(url()).toBe('/admin/sitio');
    expect(buscar('header [data-accion="crear-sitio"]')).not.toBeNull();
  });

  it('con varios sitios se queda en la lista aunque no haya productos disponibles', async () => {
    await abrir([respuestaSitio(), respuestaSitio({ id: SITIO_PSI_ID, producto_codigo: 'PSI', producto_nombre: 'PsicoAgenda' })], []);
    expect(url()).toBe('/admin/sitio');
    expect(filas()).toHaveLength(2);
  });

  it('sin plat.sitio.configurar no ofrece «Crear sitio»', async () => {
    sesion.conPermisos(PERMISOS_CMS_UI.consultar);
    await abrir([], [SAZONPOS]);
    expect(buscar('[data-vacio="sin-sitios"]')).not.toBeNull();
    expect(buscar('[data-accion="crear-sitio"]')).toBeNull();
  });

  it('«Crear sitio» abre el panel con los productos; al crear navega al detalle con el aviso «Sitio creado»', async () => {
    const creado: Sitio = sitioDePrueba();
    panel.abrir.mockReturnValue({ afterClosed: () => of(creado) });
    await abrir([], [SAZONPOS]);

    (buscar('[data-accion="crear-sitio"]') as HTMLButtonElement).click();
    await estable();

    expect(panel.abrir).toHaveBeenCalledWith(PanelCrearSitioComponent, {
      datos: { productos: [{ productoCodigo: 'REST', productoNombre: 'SazónPOS', dominioBase: 'sazonpos.pe' }] },
    });
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Sitio creado');
    expect(url()).toBe(`/admin/sitio/${SITIO_ID}`);
  });

  it('si se cancela el panel no navega ni avisa', async () => {
    panel.abrir.mockReturnValue({ afterClosed: () => of(undefined) });
    await abrir([], [SAZONPOS]);

    (buscar('[data-accion="crear-sitio"]') as HTMLButtonElement).click();
    await estable();

    expect(avisos.toast).not.toHaveBeenCalled();
    expect(url()).toBe('/admin/sitio');
  });

  it('un error de la API se muestra con su mensaje en español', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'admin/sitio', component: SitiosListaPage }]),
        { provide: SesionService, useValue: sesion },
        { provide: PanelLateralService, useValue: panel },
        { provide: AvisosService, useValue: avisos },
      ],
    });
    http = prepararHttpDePrueba();
    harness = await RouterTestingHarness.create('/admin/sitio');
    await estable();
    http.expectOne(URL_SITIOS).flush({ codigo: 'SITIO_NO_ENCONTRADO' }, { status: 404, statusText: 'Not Found' });
    http.expectOne(URL_PRODUCTOS).flush([]);
    await estable();

    expect(texto('[data-error="api"]')).toBe('El sitio no existe.');
  });
});
