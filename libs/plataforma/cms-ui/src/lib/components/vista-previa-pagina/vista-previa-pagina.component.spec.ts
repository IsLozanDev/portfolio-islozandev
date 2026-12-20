import { TestBed, type ComponentFixture } from '@angular/core/testing';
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

  it('muestra la nota de lo que se completa en el sitio publicado', () => {
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('los mapas y los bloques del producto se completan en el sitio publicado');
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
});
