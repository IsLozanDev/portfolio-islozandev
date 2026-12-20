import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PaginaComponent, type MarcoResuelto } from '@vitrina/plataforma/cms-render';
import { vi } from 'vitest';
import { bloqueTextoDePrueba, IMAGEN_ID, URL_IMAGEN } from '../../../testing/pagina-de-prueba';
import { ALTO_MARCO_PX, ANCHO_ESCRITORIO_PX, ANCHO_MOVIL_PX, VistaPreviaPaginaComponent } from './vista-previa-pagina.component';

describe('VistaPreviaPaginaComponent (spec 84b)', () => {
  let fixture: ComponentFixture<VistaPreviaPaginaComponent>;
  let elegidos: string[];

  const buscar = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector(selector);
  const contenido = () => buscar('[data-vista-previa]') as HTMLElement;

  beforeEach(async () => {
    elegidos = [];
    fixture = TestBed.createComponent(VistaPreviaPaginaComponent);
    fixture.componentRef.setInput('bloques', [
      bloqueTextoDePrueba({ contenido: { cuerpo: '**Negrita** y <script>alert(1)</script> [enlace](/carta)' } }),
      { id: 'hero-1', tipo: 'hero', contenido: { titulo: 'Bienvenidos', imagen: { archivo_id: IMAGEN_ID, alt: 'Fachada' } } },
    ]);
    fixture.componentRef.setInput('imagenes', { [IMAGEN_ID]: URL_IMAGEN });
    fixture.componentInstance.bloqueElegido.subscribe((bloqueId) => elegidos.push(bloqueId));
    await fixture.whenStable();
  });

  it('empieza en escritorio a 1280 px y el conmutador pasa a 390 px', async () => {
    expect(contenido().style.width).toBe(`${ANCHO_ESCRITORIO_PX}px`);
    expect(buscar('[data-ancho="escritorio"]')?.getAttribute('aria-pressed')).toBe('true');

    (buscar('[data-ancho="movil"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(contenido().style.width).toBe(`${ANCHO_MOVIL_PX}px`);
    expect(contenido().getAttribute('data-modo')).toBe('movil');
  });

  it('pinta Markdown sin ejecutar HTML y la imagen subida con su URL', () => {
    expect(contenido().querySelector('strong')?.textContent).toBe('Negrita');
    expect(contenido().querySelector('script')).toBeNull();
    expect(contenido().querySelector('img[alt="Fachada"]')?.getAttribute('src')).toBe(URL_IMAGEN);
  });

  it('un clic en un bloque avisa cuál es y no sigue los enlaces', () => {
    const enlace = contenido().querySelector('a[href="/carta"]') as HTMLAnchorElement;
    const evento = new MouseEvent('click', { bubbles: true, cancelable: true });
    enlace.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(elegidos).toEqual([bloqueTextoDePrueba().id]);
  });

  it('pide a la página mapas sin interacción: la escala de la vista previa desalinea los gestos (spec 84g)', () => {
    const pagina = fixture.debugElement.query(By.directive(PaginaComponent)).componentInstance as PaginaComponent;
    expect(pagina.mapasInteractivos()).toBe(false);
  });

  it('muestra la nota de lo que se completa en el sitio publicado y que los mapas no se arrastran', () => {
    const texto = (fixture.nativeElement as HTMLElement).textContent;
    expect(texto).toContain('los bloques del producto se completan en el sitio publicado');
    expect(texto).toContain('Los mapas no se arrastran aquí.');
  });

  describe('movimiento (spec 84c)', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('el marco tiene alto fijo y da a la página su alto de visor', () => {
      expect((buscar('[data-marco]') as HTMLElement).style.height).toBe(`${ALTO_MARCO_PX}px`);
      expect(contenido().style.getPropertyValue('--cms-alto-visor')).toMatch(/px$/);
    });

    it('el interruptor «Movimiento» empieza encendido y al apagarlo la página queda quieta', async () => {
      expect(buscar('.cms-pagina')?.classList).toContain('cms-con-movimiento');

      (buscar('[data-interruptor="movimiento"] button') as HTMLButtonElement).click();
      await fixture.whenStable();

      expect(buscar('.cms-pagina')?.classList).not.toContain('cms-con-movimiento');
    });

    it('sin soporte de animation-timeline muestra la nota; con soporte no', async () => {
      vi.stubGlobal('CSS', { supports: () => false });
      const sinSoporte = TestBed.createComponent(VistaPreviaPaginaComponent);
      sinSoporte.componentRef.setInput('bloques', []);
      await sinSoporte.whenStable();
      expect((sinSoporte.nativeElement as HTMLElement).querySelector('[data-nota="sin-soporte-movimiento"]')?.textContent?.trim()).toBe(
        'Este navegador no muestra el movimiento; sus visitantes con navegador compatible sí lo verán.',
      );

      vi.stubGlobal('CSS', { supports: () => true });
      const conSoporte = TestBed.createComponent(VistaPreviaPaginaComponent);
      conSoporte.componentRef.setInput('bloques', []);
      await conSoporte.whenStable();
      expect((conSoporte.nativeElement as HTMLElement).querySelector('[data-nota="sin-soporte-movimiento"]')).toBeNull();
    });
  });

  describe('marco del sitio (spec 84d)', () => {
    const marco: MarcoResuelto = {
      nombre: 'Pollería Don Lucho',
      navegacion: [
        { etiqueta: 'Historia', ruta: '/', href: '/#historia', ancla: 'historia', publicada: true },
        { etiqueta: 'Locales', ruta: '/locales', href: '/locales', ancla: null, publicada: true },
      ],
      legales: {},
    };

    beforeEach(async () => {
      fixture.componentRef.setInput('bloques', [{ ...bloqueTextoDePrueba(), ancla: 'historia' }]);
      fixture.componentRef.setInput('marcoSitio', marco);
      fixture.componentRef.setInput('ruta', '/');
      await fixture.whenStable();
    });

    const clic = (elemento: Element) => {
      const evento = new MouseEvent('click', { bubbles: true, cancelable: true });
      elemento.dispatchEvent(evento);
      return evento;
    };

    it('pinta la cabecera y el pie del sitio con el aviso de dónde se editan', () => {
      expect(contenido().querySelector('[data-cabecera] .nombre')?.textContent?.trim()).toBe('Pollería Don Lucho');
      expect(contenido().querySelector('[data-pie]')).not.toBeNull();
      expect(buscar('[data-aviso="marco"] span')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Cabecera y pie del sitio. Es el mismo en todas las páginas; se edita en Sitio web › Cabecera y pie.',
      );
    });

    it('un clic en un enlace a una sección de esta página desplaza el marco hasta ella, sin navegar ni elegir bloque', () => {
      const marco = buscar('[data-marco]') as HTMLElement;
      const desplazar = vi.fn();
      marco.scrollTo = desplazar;
      const evento = clic(contenido().querySelector('header nav.enlaces a[href="#historia"]') as Element);
      expect(evento.defaultPrevented).toBe(true);
      expect(desplazar).toHaveBeenCalledWith(expect.objectContaining({ top: expect.any(Number) }));
      expect(elegidos).toEqual([]);
    });

    it('un enlace a otra página no navega', () => {
      const evento = clic(contenido().querySelector('header nav.enlaces a[href="/locales"]') as Element);
      expect(evento.defaultPrevented).toBe(true);
    });

    it('sin marco configurado no hay aviso', async () => {
      fixture.componentRef.setInput('marcoSitio', { navegacion: [], legales: {} });
      await fixture.whenStable();
      expect(buscar('[data-aviso="marco"]')).toBeNull();
    });
  });
});
