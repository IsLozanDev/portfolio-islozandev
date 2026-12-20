import type { HttpTestingController } from '@angular/common/http/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { BloquePagina } from '@vitrina/plataforma/cms-render';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { BehaviorSubject, map, of } from 'rxjs';
import { vi } from 'vitest';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import {
  bloqueTextoDePrueba,
  PAGINA_ID,
  PUBLICADA_EN,
  respuestaDetallePagina,
  respuestaSitioDePaginas,
  TIPO_SUCURSALES,
} from '../../../testing/pagina-de-prueba';
import type { DetallePaginaRespuesta } from '../../models/pagina';
import { PERMISOS_CMS_UI } from '../../models/permisos-cms';
import { PanelBloqueComponent } from '../../components/panel-bloque/panel-bloque.component';
import { PaginaEditorPage } from './pagina-editor.page';

const URL_CMS = `${API_URL}/cms`;
const URL_PAGINA = `${URL_CMS}/paginas/${PAGINA_ID}`;
const MAPA: BloquePagina = { id: 'mapa-1', tipo: 'mapa', contenido: { direccion: 'Av. Larco 345' } };
const SUCURSALES: BloquePagina = { id: 'suc-1', tipo: 'plat.sucursales', contenido: { mostrar_telefono: true, mostrar_mapa: false } };
const PUBLICADA = { estado: 'PUBLICADA', version_publicada: 1, publicada_en: PUBLICADA_EN } as const;
const VERSION_PUBLICADA = { numero: 1, titulo: 'Inicio', bloques: [bloqueTextoDePrueba()] };

@Component({ selector: 'vit-lista-de-prueba', template: '' })
class ListaDePrueba {}

describe('PaginaEditorPage (spec 84b)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let sesion: DobleSesion;
  let pantallaAngosta: BehaviorSubject<boolean>;
  let panel: { abrir: ReturnType<typeof vi.fn> };
  let avisos: { toast: ReturnType<typeof vi.fn>; confirmar: ReturnType<typeof vi.fn>; confirmarDestructiva: ReturnType<typeof vi.fn> };

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const buscar = (selector: string) => elemento()?.querySelector(selector) ?? null;
  const todos = (selector: string) => [...elemento().querySelectorAll(selector)] as HTMLElement[];
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const boton = (selector: string) => buscar(selector) as HTMLButtonElement;
  const nombresDeBloques = () => todos('vit-lista-bloques [data-nombre]').map((nombre) => nombre.firstChild?.textContent?.trim());
  const editor = () => harness.routeDebugElement?.componentInstance as PaginaEditorPage;

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await harness.fixture.whenStable();
  }

  async function abrir(detalle: DetallePaginaRespuesta = respuestaDetallePagina(), sitio = respuestaSitioDePaginas()): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/paginas/:paginaId', component: PaginaEditorPage },
          { path: 'admin/paginas', component: ListaDePrueba },
        ]),
        { provide: SesionService, useValue: sesion },
        { provide: AvisosService, useValue: avisos },
        { provide: PanelLateralService, useValue: panel },
        { provide: BreakpointObserver, useValue: { observe: () => pantallaAngosta.pipe(map((matches) => ({ matches, breakpoints: {} }))) } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = prepararHttpDePrueba();
    harness = await RouterTestingHarness.create(`/admin/paginas/${PAGINA_ID}`);
    await estable();
    http.expectOne({ method: 'GET', url: URL_PAGINA }).flush(detalle);
    http.expectOne(`${URL_CMS}/sitios-de-paginas`).flush([sitio]);
    http.expectOne(`${URL_CMS}/tipos-bloque`).flush([{ codigo: TIPO_SUCURSALES.codigo, nombre: 'Sucursales', dinamico: true, esquema: TIPO_SUCURSALES.esquema }]);
    await estable();
  }

  async function escribir(campo: string, valor: string): Promise<void> {
    const entrada = buscar(`[data-campo="${campo}"]`) as HTMLInputElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await estable();
  }

  async function clic(selector: string): Promise<void> {
    boton(selector).click();
    await estable();
  }

  beforeEach(() => {
    sesion = new DobleSesion().conPermisos(PERMISOS_CMS_UI.consultarPaginas, PERMISOS_CMS_UI.editarPaginas);
    pantallaAngosta = new BehaviorSubject(false);
    panel = { abrir: vi.fn() };
    avisos = { toast: vi.fn(), confirmar: vi.fn(async () => true), confirmarDestructiva: vi.fn(async () => ({ confirmado: true })) };
  });

  afterEach(() => http.verify());

  it('muestra encabezado, datos y bloques con nombre, resumen y «Del producto»', async () => {
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'Nuestros especialistas', bloques: [bloqueTextoDePrueba(), MAPA, SUCURSALES] } }));

    expect(texto('h1')).toBe('Nuestros especialistas');
    expect(texto('[data-chip="estado"]')).toBe('Borrador');
    expect((buscar('[data-campo="slug"]') as HTMLInputElement).value).toBe('especialistas');
    expect(nombresDeBloques()).toEqual(['Texto', 'Mapa', 'Sucursales']);
    expect(todos('vit-lista-bloques [data-detalle]')[0].textContent).toContain('Nuestra historia');
    expect(buscar('[data-chip="del-producto"]')?.textContent).toContain('Del producto');
    expect(texto('[data-cuenta]')).toBe('3 de 30 bloques');
  });

  it('el primero no tiene «Subir» ni el último «Bajar»; «Bajar» cambia el orden y marca cambios', async () => {
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques: [bloqueTextoDePrueba(), MAPA] } }));
    const filas = todos('vit-lista-bloques [data-bloque-id]');
    expect(filas[0].querySelector('[data-accion="subir"]')).toBeNull();
    expect(filas[1].querySelector('[data-accion="bajar"]')).toBeNull();

    (filas[0].querySelector('[data-accion="bajar"]') as HTMLButtonElement).click();
    await estable();

    expect(nombresDeBloques()).toEqual(['Mapa', 'Texto']);
    expect(buscar('[data-chip="cambios-sin-guardar"]')).not.toBeNull();
    expect(editor().tieneCambiosSinGuardar()).toBe(true);
  });

  it('«Quitar» cambia la lista sin llamar a la API; «Descartar cambios» la restaura', async () => {
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques: [bloqueTextoDePrueba(), MAPA] } }));
    (todos('vit-lista-bloques [data-bloque-id]')[1].querySelector('[data-accion="quitar"]') as HTMLButtonElement).click();
    await estable();
    expect(nombresDeBloques()).toEqual(['Texto']);

    await clic('vit-acciones-formulario button[type="button"]');
    expect(nombresDeBloques()).toEqual(['Texto', 'Mapa']);
    expect(editor().tieneCambiosSinGuardar()).toBe(false);
  });

  it('«Agregar bloque» abre el panel con los tipos del producto y suma el bloque al final, sin llamar a la API', async () => {
    panel.abrir.mockReturnValue({ afterClosed: () => of({ tipo: 'plat.sucursales', contenido: { mostrar_telefono: true, mostrar_mapa: true } }) });
    await abrir();
    await clic('[data-accion="agregar-bloque"]');

    const [componente, opciones] = panel.abrir.mock.calls[0];
    expect(componente).toBe(PanelBloqueComponent);
    expect(opciones.datos).toEqual(expect.objectContaining({ paginaId: PAGINA_ID, bloque: undefined }));
    expect(opciones.datos.tiposDinamicos.map((tipo: { codigo: string }) => tipo.codigo)).toEqual(['plat.sucursales']);
    expect(nombresDeBloques()).toEqual(['Texto', 'Sucursales']);
    expect(editor().tieneCambiosSinGuardar()).toBe(true);
  });

  it('«Editar» abre el panel con el bloque y cambia su contenido', async () => {
    panel.abrir.mockReturnValue({ afterClosed: () => of({ tipo: 'texto', contenido: { titulo: 'Quiénes somos', cuerpo: 'Desde 1998' } }) });
    await abrir();
    await clic('[data-accion="editar"]');
    expect(panel.abrir.mock.calls[0][1].datos.bloque).toEqual({ tipo: 'texto', contenido: bloqueTextoDePrueba().contenido });
    expect(todos('vit-lista-bloques [data-detalle]')[0].textContent).toContain('Quiénes somos');
  });

  it('cancelar el panel no cambia nada', async () => {
    panel.abrir.mockReturnValue({ afterClosed: () => of(undefined) });
    await abrir();
    await clic('[data-accion="editar"]');
    expect(editor().tieneCambiosSinGuardar()).toBe(false);
  });

  it('«Guardar borrador» envía título, slug, bloques y versión, y avisa', async () => {
    await abrir();
    await escribir('titulo', 'Especialistas');
    await clic('button[type="submit"]');

    const pedido = http.expectOne({ method: 'PUT', url: `${URL_PAGINA}/borrador` });
    expect(pedido.request.body).toEqual({ titulo: 'Especialistas', slug: 'especialistas', bloques: [bloqueTextoDePrueba()], version: 1 });
    pedido.flush(respuestaDetallePagina({ titulo: 'Especialistas', version: 2, borrador: { numero: 1, titulo: 'Especialistas', bloques: [bloqueTextoDePrueba()] } }));
    await estable();

    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Borrador guardado');
    expect(editor().tieneCambiosSinGuardar()).toBe(false);
  });

  it('«Publicar» con cambios locales guarda y luego publica con la versión nueva', async () => {
    await abrir();
    await escribir('titulo', 'Especialistas');
    await clic('[data-accion="publicar"]');

    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ texto: 'La página quedará visible en el sitio.' }));
    http.expectOne({ method: 'PUT', url: `${URL_PAGINA}/borrador` }).flush(respuestaDetallePagina({ version: 2 }));
    await estable();
    const publicar = http.expectOne({ method: 'POST', url: `${URL_PAGINA}/publicar` });
    expect(publicar.request.body).toEqual({ version: 2 });
    publicar.flush(respuestaDetallePagina({ ...PUBLICADA, version: 3, tiene_borrador: false, borrador: null, publicada: VERSION_PUBLICADA }));
    await estable();

    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Página publicada');
    expect(texto('[data-chip="estado"]')).toBe('Publicada');
  });

  it('si el guardado falla, no publica', async () => {
    await abrir();
    await escribir('titulo', 'Especialistas');
    await clic('[data-accion="publicar"]');
    http.expectOne(`${URL_PAGINA}/borrador`).flush({ codigo: 'CONFLICTO_VERSION', mensaje: 'x' }, { status: 409, statusText: 'Conflict' });
    await estable();
    http.expectNone(`${URL_PAGINA}/publicar`);
  });

  it('sin bloques muestra «Agregue el primer bloque» y «Publicar» deshabilitado', async () => {
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques: [] } }));
    expect(texto('[data-vacio="sin-bloques"]')).toContain('Agregue el primer bloque');
    expect(boton('[data-accion="publicar"]').disabled).toBe(true);
  });

  it('con 30 bloques «Agregar bloque» queda deshabilitado', async () => {
    const bloques = Array.from({ length: 30 }, (_, indice) => bloqueTextoDePrueba({ id: `b${indice}` }));
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques } }));
    expect(boton('[data-accion="agregar-bloque"]').disabled).toBe(true);
  });

  it('CONFLICTO_VERSION muestra «Otro usuario modificó la página; recargue» y «Recargar» trae la página', async () => {
    await abrir();
    await escribir('titulo', 'Especialistas');
    await clic('button[type="submit"]');
    http.expectOne(`${URL_PAGINA}/borrador`).flush({ codigo: 'CONFLICTO_VERSION', mensaje: 'x' }, { status: 409, statusText: 'Conflict' });
    await estable();
    expect(texto('[data-error="editor"]')).toContain('Otro usuario modificó la página; recargue');

    await clic('[data-accion="recargar"]');
    http.expectOne({ method: 'GET', url: URL_PAGINA }).flush(respuestaDetallePagina({ titulo: 'Equipo', version: 5, borrador: { numero: 2, titulo: 'Equipo', bloques: [] } }));
    await estable();
    expect(buscar('[data-error="editor"]')).toBeNull();
    expect((buscar('[data-campo="titulo"]') as HTMLInputElement).value).toBe('Equipo');
  });

  it('BLOQUE_INVALIDO marca la fila del bloque con el motivo y avisa arriba', async () => {
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques: [bloqueTextoDePrueba(), MAPA] } }));
    await escribir('titulo', 'Contacto');
    await clic('button[type="submit"]');
    http
      .expectOne(`${URL_PAGINA}/borrador`)
      .flush({ codigo: 'BLOQUE_INVALIDO', mensaje: 'Bloque 2, latitud: requerido', indice: 1, campo: 'latitud' }, { status: 422, statusText: 'Unprocessable Entity' });
    await estable();

    const filaConError = buscar('[data-error="bloque"]') as HTMLElement;
    expect(filaConError.getAttribute('data-bloque-id')).toBe('mapa-1');
    expect(filaConError.textContent).toContain('Bloque 2, latitud: requerido');
    expect(texto('[data-error="editor"]')).toContain('el bloque 2 (Mapa) tiene un error');
  });

  it('PAGINA_DEMASIADO_GRANDE muestra el motivo con el límite', async () => {
    await abrir();
    await escribir('titulo', 'Contacto');
    await clic('button[type="submit"]');
    http
      .expectOne(`${URL_PAGINA}/borrador`)
      .flush({ codigo: 'PAGINA_DEMASIADO_GRANDE', mensaje: 'La página es demasiado grande: máximo 256 KB' }, { status: 422, statusText: 'Unprocessable Entity' });
    await estable();
    expect(texto('[data-error="editor"]')).toContain('máximo 256 KB');
  });

  it('una página publicada tiene el slug fijo y ofrece «Descartar borrador» y «Despublicar»', async () => {
    await abrir(respuestaDetallePagina({ ...PUBLICADA, tiene_borrador: true, publicada: VERSION_PUBLICADA }));
    expect((buscar('[data-campo="slug"]') as HTMLInputElement).disabled).toBe(true);
    expect(texto('[data-ayuda="slug"]')).toBe('El slug no cambia después de publicar.');
    expect(texto('[data-chip="cambios-sin-publicar"]')).toBe('Cambios sin publicar');

    await clic('[data-accion="menu"]');
    expect(document.querySelector('.mat-mdc-menu-panel [data-accion="descartar-borrador"]')).not.toBeNull();
    (document.querySelector('.mat-mdc-menu-panel [data-accion="despublicar"]') as HTMLButtonElement).click();
    await estable();
    expect(avisos.confirmarDestructiva).toHaveBeenCalled();
    http.expectOne({ method: 'POST', url: `${URL_PAGINA}/despublicar` }).flush(respuestaDetallePagina({ ...PUBLICADA, estado: 'DESPUBLICADA' }));
    await estable();
    expect(texto('[data-chip="estado"]')).toBe('Despublicada');
  });

  it('«Descartar borrador» vuelve al contenido publicado', async () => {
    await abrir(respuestaDetallePagina({ ...PUBLICADA, tiene_borrador: true, publicada: VERSION_PUBLICADA, borrador: { numero: 2, titulo: 'Inicio nuevo', bloques: [MAPA] } }));
    expect(nombresDeBloques()).toEqual(['Mapa']);
    await clic('[data-accion="menu"]');
    (document.querySelector('.mat-mdc-menu-panel [data-accion="descartar-borrador"]') as HTMLButtonElement).click();
    await estable();
    http.expectOne({ method: 'DELETE', url: `${URL_PAGINA}/borrador` }).flush(respuestaDetallePagina({ ...PUBLICADA, tiene_borrador: false, borrador: null, publicada: VERSION_PUBLICADA }));
    await estable();
    expect(nombresDeBloques()).toEqual(['Texto']);
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Borrador descartado');
  });

  it('la portada lo dice en la ayuda del slug', async () => {
    await abrir(respuestaDetallePagina({ ...PUBLICADA, es_portada: true, publicada: VERSION_PUBLICADA }));
    expect(texto('[data-ayuda="slug"]')).toBe('El slug no cambia después de publicar. Por ser la portada, también se ve en donlucho.sazonpos.pe.');
  });

  it('la vista previa pinta el borrador local con la marca del sitio y sigue los cambios sin guardar', async () => {
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques: [bloqueTextoDePrueba(), MAPA, SUCURSALES] } }));
    const vista = () => [...elemento().querySelectorAll('[data-vista-previa] section[data-bloque-id]')].map((bloque) => bloque.getAttribute('data-tipo'));
    expect(vista()).toEqual(['texto', 'mapa', 'plat.sucursales']);
    expect((buscar('[data-vista-previa] .cms-pagina') as HTMLElement).getAttribute('style')).toContain('--sitio-color-primario: #a63a12');
    expect(texto('[data-vista-previa] [data-marcador]')).toContain('Sucursales');

    (todos('vit-lista-bloques [data-bloque-id]')[0].querySelector('[data-accion="bajar"]') as HTMLButtonElement).click();
    await estable();
    expect(vista()).toEqual(['mapa', 'texto', 'plat.sucursales']);
  });

  describe('anclas y marco del sitio (spec 84d)', () => {
    const conAnclas = () =>
      respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques: [bloqueTextoDePrueba({ ancla: 'historia' }), { ...MAPA, ancla: 'contacto' }] } });

    it('la lista muestra #ancla junto al bloque que la tiene', async () => {
      await abrir(conAnclas());
      expect(todos('vit-lista-bloques [data-ancla]').map((ancla) => ancla.textContent?.trim())).toEqual(['#historia', '#contacto']);
    });

    it('«Editar» pasa al panel el ancla del bloque y las de los demás, y guarda la nueva', async () => {
      panel.abrir.mockReturnValue({ afterClosed: () => of({ tipo: 'texto', contenido: bloqueTextoDePrueba().contenido, ancla: 'nosotros' }) });
      await abrir(conAnclas());
      await clic('[data-accion="editar"]');
      const datos = panel.abrir.mock.calls[0][1].datos;
      expect(datos.bloque.ancla).toBe('historia');
      expect(datos.anclasOcupadas).toEqual(['contacto']);
      expect(todos('vit-lista-bloques [data-ancla]')[0].textContent?.trim()).toBe('#nosotros');
      expect(editor().tieneCambiosSinGuardar()).toBe(true);
    });

    it('la vista previa pinta la cabecera y el pie del sitio con el aviso; el enlace a una sección de la portada queda en #ancla', async () => {
      const marco = {
        nombre: 'Pollería Don Lucho',
        navegacion: [{ etiqueta: 'Historia', ruta: '/', href: '/#historia', ancla: 'historia', publicada: true }],
        legales: {},
      };
      await abrir(respuestaDetallePagina({ ...conAnclas(), es_portada: true }), respuestaSitioDePaginas({ marco }));
      expect(buscar('[data-vista-previa] header nav.enlaces a')?.getAttribute('href')).toBe('#historia');
      expect(buscar('[data-vista-previa] [data-pie]')).not.toBeNull();
      expect(texto('[data-aviso="marco"]')).toContain('se edita en Sitio web › Cabecera y pie');
    });
  });

  it('un clic en un bloque de la vista previa lo resalta en la lista', async () => {
    await abrir(respuestaDetallePagina({ borrador: { numero: 1, titulo: 'X', bloques: [bloqueTextoDePrueba(), MAPA] } }));
    (buscar('[data-vista-previa] section[data-bloque-id="mapa-1"]') as HTMLElement).click();
    await estable();
    expect(buscar('vit-lista-bloques [aria-current="true"]')?.getAttribute('data-bloque-id')).toBe('mapa-1');
  });

  it('bajo 1024 px muestra las pestañas «Contenido» y «Vista previa»', async () => {
    pantallaAngosta.next(true);
    await abrir();
    expect(texto('[data-pestana="contenido"]')).toBe('Contenido');
    expect(buscar('vit-lista-bloques')).not.toBeNull();
    expect(buscar('vit-vista-previa-pagina')).toBeNull();

    await clic('[data-pestana="vista"]');
    expect(buscar('vit-lista-bloques')).toBeNull();
    (buscar('[data-vista-previa] section[data-bloque-id]') as HTMLElement).click();
    await estable();
    expect(buscar('vit-lista-bloques [aria-current="true"]')).not.toBeNull();
  });

  it('en pantalla ancha no hay pestañas: las dos columnas a la vez', async () => {
    await abrir();
    expect(buscar('[role="tablist"]')).toBeNull();
    expect(buscar('vit-lista-bloques')).not.toBeNull();
    expect(buscar('vit-vista-previa-pagina')).not.toBeNull();
  });

  it('sin plat.pagina.editar es de solo lectura: sin acciones ni botones de fila', async () => {
    sesion.conPermisos(PERMISOS_CMS_UI.consultarPaginas);
    await abrir();
    expect(buscar('[data-solo-lectura]')).not.toBeNull();
    expect(buscar('[data-accion="publicar"]')).toBeNull();
    expect(buscar('button[type="submit"]')).toBeNull();
    expect(buscar('[data-accion="quitar"]')).toBeNull();
    expect(buscar('[data-accion="arrastrar"]')).toBeNull();
    expect(buscar('[data-accion="agregar-bloque"]')).toBeNull();
    expect((buscar('[data-campo="titulo"]') as HTMLInputElement).disabled).toBe(true);
    expect(buscar('[data-vista-previa] section[data-bloque-id]')).not.toBeNull();
  });
});
