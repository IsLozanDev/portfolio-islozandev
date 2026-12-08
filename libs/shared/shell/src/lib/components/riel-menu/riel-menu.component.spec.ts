import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import type { NodoMenu } from '../../models/nodo-menu';
import { InsigniasMenuService } from '../../services/insignias-menu.service';
import { RETARDO_APERTURA_MS, RETARDO_CIERRE_MS, RielMenuComponent } from './riel-menu.component';

@Component({ selector: 'vit-pagina-riel', template: '' })
class Pagina {}

const MENU: NodoMenu[] = [
  { codigo: 'inicio', nombre: 'Inicio', ruta: '/', icono: 'home', hijos: [] },
  {
    codigo: 'ventas',
    nombre: 'Ventas',
    ruta: null,
    icono: 'point_of_sale',
    hijos: [
      { codigo: 'pedidos', nombre: 'Pedidos', ruta: '/ventas/pedidos', icono: 'list', hijos: [] },
      {
        codigo: 'comprobantes',
        nombre: 'Comprobantes',
        ruta: null,
        icono: 'receipt',
        hijos: [{ codigo: 'boletas', nombre: 'Boletas', ruta: '/ventas/comprobantes/boletas', icono: 'receipt', hijos: [] }],
      },
    ],
  },
  {
    codigo: 'compras',
    nombre: 'Compras',
    ruta: null,
    icono: 'shopping_cart',
    hijos: [{ codigo: 'ordenes', nombre: 'Órdenes', ruta: '/compras/ordenes', icono: 'list', hijos: [] }],
  },
];

const limpiarOverlays = () => document.querySelectorAll('.cdk-overlay-container').forEach((contenedor) => contenedor.replaceChildren());

describe('RielMenuComponent', () => {
  let fixture: ComponentFixture<RielMenuComponent>;
  let elemento: HTMLElement;

  async function crear(urlInicial = '/'): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: Pagina }])] });
    await TestBed.inject(Router).navigateByUrl(urlInicial);
    fixture = TestBed.createComponent(RielMenuComponent);
    fixture.componentRef.setInput('nodos', MENU);
    await fixture.whenStable();
    elemento = fixture.nativeElement;
  }

  const botonDe = (nombre: string) => elemento.querySelector<HTMLElement>(`nav [aria-label="${nombre}"]`) as HTMLElement;
  const panel = () => document.querySelector<HTMLElement>('.vit-panel-riel');
  const enlacesDelPanel = () => [...(panel()?.querySelectorAll<HTMLAnchorElement>('a') ?? [])];
  const clicConMouse = (destino: HTMLElement) => destino.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  const pasarMouse = (destino: HTMLElement, tipo: 'mouseenter' | 'mouseleave') => destino.dispatchEvent(new MouseEvent(tipo));

  function pulsarTecla(tecla: string, opciones: KeyboardEventInit = {}): KeyboardEvent {
    const evento = new KeyboardEvent('keydown', { key: tecla, bubbles: true, cancelable: true, ...opciones });
    (document.activeElement ?? document.body).dispatchEvent(evento);
    return evento;
  }

  afterEach(limpiarOverlays);

  it('pinta un botón por nodo de primer nivel con su nombre como aria-label', async () => {
    await crear();

    const nombres = [...elemento.querySelectorAll('nav [aria-label]')].map((boton) => boton.getAttribute('aria-label'));
    expect(nombres).toEqual(['Inicio', 'Ventas', 'Compras']);
    expect(elemento.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Vitrina');
  });

  it('un nodo con ruta es un enlace que navega', async () => {
    await crear('/ventas/pedidos');

    botonDe('Inicio').click();
    await fixture.whenStable();

    expect(botonDe('Inicio').getAttribute('href')).toBe('/');
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('los grupos no llevan tooltip (el panel muestra su nombre); los enlaces directos sí', async () => {
    await crear();

    expect(botonDe('Ventas').classList).not.toContain('mat-mdc-tooltip-trigger');
    expect(botonDe('Inicio').classList).toContain('mat-mdc-tooltip-trigger');
  });

  describe('al pasar el mouse', () => {
    /** Con temporizadores falsos `whenStable` no termina: se vacían las promesas y se pinta a mano. */
    async function pintar(): Promise<void> {
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
    }

    async function esperar(milisegundos: number): Promise<void> {
      await vi.advanceTimersByTimeAsync(milisegundos);
      fixture.detectChanges();
    }

    async function abrirConMouse(nombre: string): Promise<void> {
      pasarMouse(botonDe(nombre), 'mouseenter');
      await esperar(RETARDO_APERTURA_MS);
    }

    beforeEach(async () => {
      await crear();
      vi.useFakeTimers();
    });

    afterEach(() => vi.useRealTimers());

    it('abre el panel del grupo tras un respiro, sin clic', async () => {
      pasarMouse(botonDe('Ventas'), 'mouseenter');
      await esperar(RETARDO_APERTURA_MS - 1);
      expect(panel()).toBeNull();

      await esperar(1);

      expect(panel()?.textContent).toContain('Pedidos');
      expect(botonDe('Ventas').getAttribute('aria-expanded')).toBe('true');
      expect(botonDe('Ventas').getAttribute('aria-controls')).toBe(panel()?.id);
      expect(panel()?.getAttribute('aria-label')).toBe('Ventas');
    });

    it('salir antes del respiro no abre nada', async () => {
      pasarMouse(botonDe('Ventas'), 'mouseenter');
      await esperar(RETARDO_APERTURA_MS / 2);
      pasarMouse(botonDe('Ventas'), 'mouseleave');
      await esperar(RETARDO_APERTURA_MS);

      expect(panel()).toBeNull();
    });

    it('con un panel abierto, pasar a otro grupo cambia de panel al instante', async () => {
      await abrirConMouse('Ventas');

      pasarMouse(botonDe('Ventas'), 'mouseleave');
      pasarMouse(botonDe('Compras'), 'mouseenter');
      await pintar();

      expect(panel()?.getAttribute('aria-label')).toBe('Compras');
      expect(enlacesDelPanel().map((enlace) => enlace.getAttribute('href'))).toEqual(['/compras/ordenes']);
      expect(botonDe('Ventas').getAttribute('aria-expanded')).toBe('false');
      expect(botonDe('Compras').getAttribute('aria-expanded')).toBe('true');
    });

    it('salir del botón cierra tras el retardo, salvo que el mouse entre al panel', async () => {
      await abrirConMouse('Ventas');

      pasarMouse(botonDe('Ventas'), 'mouseleave');
      await esperar(RETARDO_CIERRE_MS / 2);
      pasarMouse(panel() as HTMLElement, 'mouseenter');
      await esperar(RETARDO_CIERRE_MS);
      expect(panel()).not.toBeNull();

      pasarMouse(panel() as HTMLElement, 'mouseleave');
      await esperar(RETARDO_CIERRE_MS - 1);
      expect(panel()).not.toBeNull();

      await esperar(1);
      expect(panel()).toBeNull();
      expect(botonDe('Ventas').getAttribute('aria-expanded')).toBe('false');
    });

    it('el clic fija el panel abierto al pasar el mouse y un segundo clic lo cierra', async () => {
      await abrirConMouse('Ventas');

      clicConMouse(botonDe('Ventas'));
      await pintar();
      expect(panel()).not.toBeNull();

      clicConMouse(botonDe('Ventas'));
      await pintar();
      expect(panel()).toBeNull();
    });
  });

  it('un grupo abre con clic el panel con todo su subárbol y la sangría por nivel', async () => {
    await crear();

    clicConMouse(botonDe('Ventas'));
    await fixture.whenStable();

    expect(panel()?.querySelector('.vit-titulo-submenu')?.textContent).toContain('Ventas');
    const enlaces = enlacesDelPanel();
    expect(enlaces.map((enlace) => enlace.getAttribute('href'))).toEqual(['/ventas/pedidos', '/ventas/comprobantes/boletas']);
    expect(panel()?.querySelector('.vit-grupo-submenu')?.textContent).toContain('Comprobantes');
    expect(enlaces[0].style.paddingInlineStart).toBe('12px');
    expect(enlaces[1].style.paddingInlineStart).toBe('28px');
    expect(botonDe('Ventas').getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).not.toBe(enlaces[0]);
  });

  it('el grupo abierto lleva su propia clase, distinta de la cápsula del módulo actual', async () => {
    await crear('/ventas/pedidos');

    clicConMouse(botonDe('Compras'));
    await fixture.whenStable();
    expect(botonDe('Compras').classList).toContain('vit-riel-abierto');
    expect(botonDe('Compras').classList).not.toContain('vit-riel-activo');
    expect(botonDe('Ventas').classList).toContain('vit-riel-activo');
    expect(botonDe('Ventas').classList).not.toContain('vit-riel-abierto');

    clicConMouse(botonDe('Ventas'));
    await fixture.whenStable();
    expect(botonDe('Ventas').classList).toContain('vit-riel-abierto');
    expect(botonDe('Compras').classList).not.toContain('vit-riel-abierto');
  });

  it('el clic fuera cierra; el clic en otro grupo cambia de panel sin cerrarlo', async () => {
    await crear();
    clicConMouse(botonDe('Ventas'));
    await fixture.whenStable();

    clicConMouse(botonDe('Compras'));
    await fixture.whenStable();
    expect(panel()?.getAttribute('aria-label')).toBe('Compras');

    clicConMouse(document.body);
    await fixture.whenStable();
    expect(panel()).toBeNull();
    expect(botonDe('Compras').getAttribute('aria-expanded')).toBe('false');
  });

  it('Enter abre el panel con el foco en el primer enlace; Escape lo cierra y devuelve el foco al botón', async () => {
    await crear();

    botonDe('Ventas').focus();
    botonDe('Ventas').click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(enlacesDelPanel()[0]);

    const escape = pulsarTecla('Escape');
    await fixture.whenStable();

    expect(escape.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(botonDe('Ventas'));
  });

  it('flecha abajo abre el panel y las flechas recorren sus enlaces', async () => {
    await crear();
    botonDe('Ventas').focus();

    pulsarTecla('ArrowDown');
    await fixture.whenStable();
    const [pedidos, boletas] = enlacesDelPanel();
    expect(document.activeElement).toBe(pedidos);

    pulsarTecla('ArrowDown');
    expect(document.activeElement).toBe(boletas);
    pulsarTecla('ArrowDown');
    expect(document.activeElement).toBe(boletas);
    pulsarTecla('ArrowUp');
    expect(document.activeElement).toBe(pedidos);
  });

  it('Tab al salir por el último enlace vuelve al botón del grupo y cierra', async () => {
    await crear();
    botonDe('Ventas').focus();
    pulsarTecla('ArrowDown');
    await fixture.whenStable();

    const dentro = pulsarTecla('Tab');
    expect(dentro.defaultPrevented).toBe(false);

    enlacesDelPanel().at(-1)?.focus();
    const fuera = pulsarTecla('Tab');
    await fixture.whenStable();

    expect(fuera.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(botonDe('Ventas'));
  });

  it('Escape con el foco fuera del panel lo cierra sin mover el foco', async () => {
    await crear();
    clicConMouse(botonDe('Ventas'));
    await fixture.whenStable();
    botonDe('Inicio').focus();

    pulsarTecla('Escape');
    await fixture.whenStable();

    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(botonDe('Inicio'));
  });

  it('elegir una opción del panel navega y lo cierra', async () => {
    await crear();
    clicConMouse(botonDe('Ventas'));
    await fixture.whenStable();

    panel()?.querySelector<HTMLAnchorElement>('a[href="/ventas/pedidos"]')?.click();
    await fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/ventas/pedidos');
    expect(panel()).toBeNull();
    expect(botonDe('Ventas').getAttribute('aria-expanded')).toBe('false');
  });

  it('la opción de la página actual se resalta en el panel', async () => {
    await crear('/ventas/comprobantes/boletas');
    clicConMouse(botonDe('Ventas'));
    await fixture.whenStable();

    const [pedidos, boletas] = enlacesDelPanel();
    expect(boletas.classList).toContain('vit-submenu-activo');
    expect(boletas.getAttribute('aria-current')).toBe('page');
    expect(pedidos.classList).not.toContain('vit-submenu-activo');
  });

  it('el módulo que contiene la página actual lleva la cápsula', async () => {
    await crear('/ventas/comprobantes/boletas');

    expect(botonDe('Ventas').classList).toContain('vit-riel-activo');
    expect(botonDe('Inicio').classList).not.toContain('vit-riel-activo');
  });

  it('la raíz solo lleva la cápsula en sí misma', async () => {
    await crear('/');
    expect(botonDe('Inicio').classList).toContain('vit-riel-activo');

    await TestBed.inject(Router).navigateByUrl('/ventas/pedidos');
    await fixture.whenStable();
    expect(botonDe('Inicio').classList).not.toContain('vit-riel-activo');
    expect(botonDe('Ventas').classList).toContain('vit-riel-activo');
  });

  it('el botón de búsqueda emite buscar', async () => {
    await crear();
    let pedidos = 0;
    fixture.componentInstance.buscar.subscribe(() => pedidos++);

    elemento.querySelector<HTMLButtonElement>('button[aria-label="Buscar en el menú"]')?.click();

    expect(pedidos).toBe(1);
  });
});

describe('RielMenuComponent: insignias (spec 18)', () => {
  afterEach(limpiarOverlays);

  it('el grupo lleva la suma sobre el ícono y en su nombre accesible; el panel, la de cada opción', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: Pagina }])] });
    const insignias = TestBed.inject(InsigniasMenuService);
    insignias.fijar('pedidos', 2);
    insignias.fijar('boletas', 1);
    const fixture = TestBed.createComponent(RielMenuComponent);
    fixture.componentRef.setInput('nodos', MENU);
    await fixture.whenStable();
    const elemento: HTMLElement = fixture.nativeElement;

    const ventas = elemento.querySelector<HTMLButtonElement>('nav [aria-label="Ventas, 3 pendientes"]');
    expect(ventas?.querySelector('.vit-insignia-riel')?.textContent?.trim()).toBe('3');
    expect(elemento.querySelector('nav [aria-label="Inicio"] .vit-insignia-riel')).toBeNull();

    ventas?.click();
    await fixture.whenStable();
    const pedidos = [...document.querySelectorAll('.vit-panel-riel a')].find((enlace) => enlace.textContent?.includes('Pedidos'));
    expect(pedidos?.querySelector('.vit-insignia-menu')?.textContent?.trim()).toBe('2');
    expect(pedidos?.querySelector('.sr-only')?.textContent).toBe('Pedidos, 2 pendientes');
  });
});
