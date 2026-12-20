import type { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { PAGINA_ID, paginaDetalleDePrueba, PUBLICADA_EN, respuestaDetallePagina, respuestaResumenPagina, respuestaSitioDePaginas } from '../../../testing/pagina-de-prueba';
import { SITIO_ID } from '../../../testing/sitio-de-prueba';
import { PanelCrearPaginaComponent } from '../../components/panel-crear-pagina/panel-crear-pagina.component';
import type { ResumenPaginaRespuesta, SitioDePaginasRespuesta } from '../../models/pagina';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import { PaginasListaPage } from './paginas-lista.page';

const URL_CMS = `${API_URL}/cms`;
const URL_SITIOS = `${URL_CMS}/sitios-de-paginas`;
const urlPaginasDe = (sitioId: string) => `${URL_CMS}/sitios/${sitioId}/paginas`;
const SITIO_PSI_ID = '0193f3a0-0000-7000-8000-000000000502';
const PUBLICADA = { estado: 'PUBLICADA', version_publicada: 1, publicada_en: PUBLICADA_EN, tiene_borrador: false } as const;

@Component({ selector: 'vit-destino-paginas', template: '' })
class Destino {}

describe('PaginasListaPage (spec 84b)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let sesion: DobleSesion;
  let panel: { abrir: ReturnType<typeof vi.fn> };
  let avisos: { toast: ReturnType<typeof vi.fn>; confirmar: ReturnType<typeof vi.fn>; confirmarDestructiva: ReturnType<typeof vi.fn> };

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const buscar = (selector: string) => elemento()?.querySelector(selector) ?? null;
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const filas = () => [...elemento().querySelectorAll('tr[mat-row]')] as HTMLElement[];
  const url = () => TestBed.inject(Router).url;
  const opcionesMenu = () => [...document.querySelectorAll('.mat-mdc-menu-panel [data-accion]')].map((opcion) => opcion.getAttribute('data-accion'));

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await harness.fixture.whenStable();
  }

  async function abrir(sitios: SitioDePaginasRespuesta[], paginas: ResumenPaginaRespuesta[] = [], ruta = '/admin/paginas'): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/paginas', component: PaginasListaPage },
          { path: '**', component: Destino },
        ]),
        { provide: SesionService, useValue: sesion },
        { provide: PanelLateralService, useValue: panel },
        { provide: AvisosService, useValue: avisos },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = prepararHttpDePrueba();
    harness = await RouterTestingHarness.create(ruta);
    await estable();
    http.expectOne({ method: 'GET', url: URL_SITIOS }).flush(sitios);
    await estable();
    if (sitios.length > 0) await responderPaginas(paginas, new URL(`https://x${ruta}`).searchParams.get('sitio') ?? sitios[0].id);
  }

  async function responderPaginas(paginas: ResumenPaginaRespuesta[], sitioId = SITIO_ID): Promise<void> {
    http.expectOne({ method: 'GET', url: urlPaginasDe(sitioId) }).flush(paginas);
    await estable();
  }

  async function abrirMenu(indice = 0): Promise<void> {
    (filas()[indice].querySelector('[data-accion="menu"]') as HTMLButtonElement).click();
    await estable();
  }

  async function elegirDelMenu(accion: string): Promise<void> {
    (document.querySelector(`.mat-mdc-menu-panel [data-accion="${accion}"]`) as HTMLButtonElement).click();
    await estable();
  }

  beforeEach(() => {
    sesion = new DobleSesion().conPermisos(PERMISOS_CMS_UI.consultarPaginas, PERMISOS_CMS_UI.editarPaginas);
    panel = { abrir: vi.fn() };
    avisos = { toast: vi.fn(), confirmar: vi.fn(async () => true), confirmarDestructiva: vi.fn(async () => ({ confirmado: true, motivo: null })) };
  });

  afterEach(() => http.verify());

  it('muestra título con «Portada», slug, chips de estado y fechas', async () => {
    await abrir([respuestaSitioDePaginas()], [
      respuestaResumenPagina({ ...PUBLICADA, id: 'p1', titulo: 'Inicio', slug: 'inicio', es_portada: true }),
      respuestaResumenPagina({ ...PUBLICADA, id: 'p2', titulo: 'Nuestra carta', slug: 'carta', tiene_borrador: true }),
      respuestaResumenPagina({ id: 'p3', titulo: 'Reservas', slug: 'reservas' }),
    ]);

    expect(filas()).toHaveLength(3);
    expect(filas()[0].querySelector('[data-chip="portada"]')?.textContent).toContain('Portada');
    expect(filas()[0].textContent).toContain('/inicio');
    expect(filas()[0].textContent).toContain('Publicada');
    expect(filas()[1].querySelector('[data-chip="cambios-sin-publicar"]')?.textContent).toContain('Cambios sin publicar');
    expect(filas()[2].textContent).toContain('Borrador');
    expect(filas()[2].textContent).toContain('Sin publicar');
    expect(filas()[0].querySelector('[data-accion="abrir-pagina"]')?.getAttribute('href')).toBe(`/admin/paginas/p1?sitio=${SITIO_ID}`);
    expect(texto('[data-nota]')).toContain('3 páginas.');
  });

  it('con un solo sitio no hay selector', async () => {
    await abrir([respuestaSitioDePaginas()], [respuestaResumenPagina()]);
    expect(buscar('[data-filtro="sitio"]')).toBeNull();
  });

  it('con dos sitios, cambiar de sitio cambia la lista y deja ?sitio= en la URL', async () => {
    const psi = respuestaSitioDePaginas({ id: SITIO_PSI_ID, producto_codigo: 'PSI', producto_nombre: 'PsicoAgenda', host: 'mente.psicoagenda.pe' });
    await abrir([respuestaSitioDePaginas(), psi], [respuestaResumenPagina({ titulo: 'Carta' })]);
    expect(buscar('[data-filtro="sitio"]')).not.toBeNull();

    const pagina = harness.routeDebugElement?.componentInstance as { elegirSitio(id: string): Promise<void> };
    void pagina.elegirSitio(SITIO_PSI_ID);
    await estable();
    await responderPaginas([respuestaResumenPagina({ titulo: 'Terapia de pareja' })], SITIO_PSI_ID);

    expect(url()).toBe(`/admin/paginas?sitio=${SITIO_PSI_ID}`);
    expect(filas()[0].textContent).toContain('Terapia de pareja');
  });

  it('?sitio= en la URL elige ese sitio al entrar', async () => {
    const psi = respuestaSitioDePaginas({ id: SITIO_PSI_ID, producto_nombre: 'PsicoAgenda' });
    await abrir([respuestaSitioDePaginas(), psi], [respuestaResumenPagina({ titulo: 'Terapia' })], `/admin/paginas?sitio=${SITIO_PSI_ID}`);
    expect(filas()[0].textContent).toContain('Terapia');
  });

  it('sin sitios: «Primero cree el sitio web» con enlace a /admin/sitio si tiene plat.sitio.consultar', async () => {
    sesion.conPermisos(PERMISOS_CMS_UI.consultarPaginas, PERMISOS_CMS_UI.consultar);
    await abrir([]);
    expect(texto('[data-vacio="sin-sitios"]')).toContain('Primero cree el sitio web');
    expect(buscar('[data-accion="ir-a-sitio"]')?.getAttribute('href')).toBe('/admin/sitio');
  });

  it('sin sitios y sin plat.sitio.consultar no ofrece el enlace', async () => {
    await abrir([]);
    expect(buscar('[data-vacio="sin-sitios"]')).not.toBeNull();
    expect(buscar('[data-accion="ir-a-sitio"]')).toBeNull();
  });

  it('sin páginas: «Este sitio aún no tiene páginas» con «Crear página»', async () => {
    await abrir([respuestaSitioDePaginas()], []);
    expect(texto('[data-vacio="sin-paginas"]')).toContain('Este sitio aún no tiene páginas');
    expect(texto('[data-vacio="sin-paginas"]')).toContain('donlucho.sazonpos.pe');
    expect(buscar('[data-vacio="sin-paginas"] [data-accion="crear-pagina"]')).not.toBeNull();
  });

  it('«Crear página» abre el panel con el sitio y al crear navega al editor', async () => {
    panel.abrir.mockReturnValue({ afterClosed: () => of(paginaDetalleDePrueba()) });
    await abrir([respuestaSitioDePaginas()], []);

    (buscar('[data-accion="crear-pagina"]') as HTMLButtonElement).click();
    await estable();

    expect(panel.abrir).toHaveBeenCalledWith(PanelCrearPaginaComponent, { datos: { sitioId: SITIO_ID, host: 'donlucho.sazonpos.pe' } });
    expect(url()).toBe(`/admin/paginas/${PAGINA_ID}?sitio=${SITIO_ID}`);
  });

  it('el filtro de texto busca por título o slug en el navegador', async () => {
    await abrir([respuestaSitioDePaginas()], [
      respuestaResumenPagina({ id: 'p1', titulo: 'Inicio', slug: 'inicio' }),
      respuestaResumenPagina({ id: 'p2', titulo: 'Reservas', slug: 'reservas' }),
    ]);
    const busqueda = buscar('vit-filtros input') as HTMLInputElement;
    busqueda.value = 'reser';
    busqueda.dispatchEvent(new Event('input'));
    await new Promise((resolver) => setTimeout(resolver, 350));
    await estable();
    expect(filas()).toHaveLength(1);
    expect(filas()[0].textContent).toContain('Reservas');
  });

  it('la portada publicada solo ofrece lo que aplica: ni despublicar, ni eliminar, ni marcar como portada', async () => {
    await abrir([respuestaSitioDePaginas()], [respuestaResumenPagina({ ...PUBLICADA, es_portada: true, tiene_borrador: true })]);
    await abrirMenu();
    expect(opcionesMenu()).toEqual(['publicar']);
  });

  it('una publicada no ofrece «Eliminar»; un borrador nunca publicado sí', async () => {
    await abrir([respuestaSitioDePaginas()], [
      respuestaResumenPagina({ ...PUBLICADA, id: 'p1' }),
      respuestaResumenPagina({ id: 'p2' }),
    ]);
    await abrirMenu(0);
    expect(opcionesMenu()).toEqual(['marcar-portada', 'despublicar']);
    (document.querySelector('.cdk-overlay-backdrop') as HTMLElement).click();
    await estable();
    await abrirMenu(1);
    expect(opcionesMenu()).toEqual(['publicar', 'eliminar']);
  });

  it('«Despublicar» confirma como destructiva, llama a la API con la versión y recarga', async () => {
    await abrir([respuestaSitioDePaginas()], [respuestaResumenPagina({ ...PUBLICADA, version: 4 })]);
    await abrirMenu();
    await elegirDelMenu('despublicar');

    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Despublicar «Nuestros especialistas»?' }));
    const pedido = http.expectOne({ method: 'POST', url: `${URL_CMS}/paginas/${PAGINA_ID}/despublicar` });
    expect(pedido.request.body).toEqual({ version: 4 });
    pedido.flush(respuestaDetallePagina({ estado: 'DESPUBLICADA' }));
    await estable();
    await responderPaginas([respuestaResumenPagina({ ...PUBLICADA, estado: 'DESPUBLICADA' })]);

    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Página despublicada');
    expect(filas()[0].textContent).toContain('Despublicada');
  });

  it('«Eliminar» cancelado no llama a la API', async () => {
    avisos.confirmarDestructiva.mockResolvedValue({ confirmado: false });
    await abrir([respuestaSitioDePaginas()], [respuestaResumenPagina()]);
    await abrirMenu();
    await elegirDelMenu('eliminar');
    http.expectNone(`${URL_CMS}/paginas/${PAGINA_ID}`);
  });

  it('un error de la acción sale como aviso y recarga la lista', async () => {
    await abrir([respuestaSitioDePaginas()], [respuestaResumenPagina({ ...PUBLICADA })]);
    await abrirMenu();
    await elegirDelMenu('marcar-portada');
    http
      .expectOne(`${URL_CMS}/paginas/${PAGINA_ID}/portada`)
      .flush({ codigo: 'CONFLICTO_VERSION', mensaje: 'x' }, { status: 409, statusText: 'Conflict' });
    await estable();
    await responderPaginas([respuestaResumenPagina({ ...PUBLICADA })]);
    expect(avisos.toast).toHaveBeenCalledWith('error', 'Otro usuario modificó la página; recargue');
  });

  it('sin plat.pagina.editar no hay «Crear página» ni menú de fila', async () => {
    sesion.conPermisos(PERMISOS_CMS_UI.consultarPaginas);
    await abrir([respuestaSitioDePaginas()], [respuestaResumenPagina()]);
    expect(buscar('[data-accion="crear-pagina"]')).toBeNull();
    expect(buscar('[data-accion="menu"]')).toBeNull();
    expect(buscar('[data-accion="abrir-pagina"]')).not.toBeNull();
  });
});
