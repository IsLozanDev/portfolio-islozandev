import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { bloqueTextoDePrueba, IMAGEN_ID, URL_IMAGEN } from '../../../testing/pagina-de-prueba';
import { ANCHO_ESCRITORIO_PX, ANCHO_MOVIL_PX, VistaPreviaPaginaComponent } from './vista-previa-pagina.component';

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
});
