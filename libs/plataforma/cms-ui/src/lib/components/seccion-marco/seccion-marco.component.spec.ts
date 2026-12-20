import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { AvisosService } from '@vitrina/shared/ui';
import { vi } from 'vitest';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import {
  LOCALES_ID,
  marcoDePrueba,
  paginasEnlazablesDePrueba,
  PORTADA_ID,
  RECLAMOS_ID,
  respuestaSitio,
  SITIO_ID,
  sitioDePrueba,
} from '../../../testing/sitio-de-prueba';
import type { MarcoSitio } from '../../models/marco';
import type { Sitio } from '../../models/sitio';
import { SeccionMarcoComponent } from './seccion-marco.component';

const URL_SITIO = `${API_URL}/cms/sitios/${SITIO_ID}`;
const URL_MARCO = `${URL_SITIO}/marco`;
const URL_PAGINAS = `${URL_SITIO}/paginas-enlazables`;

describe('SeccionMarcoComponent (spec 84d)', () => {
  let fixture: ComponentFixture<SeccionMarcoComponent>;
  let http: HttpTestingController;
  let avisos: { toast: ReturnType<typeof vi.fn> };
  let guardados: Sitio[];
  let recargas: number;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const todos = (selector: string) => Array.from(elemento().querySelectorAll(selector));
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const campo = (selector: string) => buscar(selector) as HTMLInputElement;
  const enlaces = () => todos('[data-enlace-navegacion]');

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await fixture.whenStable();
  }

  async function mostrar(marco: MarcoSitio = marcoDePrueba(), editable = true): Promise<void> {
    fixture = TestBed.createComponent(SeccionMarcoComponent);
    fixture.componentRef.setInput('sitio', sitioDePrueba({ marco }));
    fixture.componentRef.setInput('editable', editable);
    fixture.componentInstance.guardado.subscribe((guardado) => guardados.push(guardado));
    fixture.componentInstance.recargar.subscribe(() => recargas++);
    await estable();
    http.expectOne({ method: 'GET', url: URL_PAGINAS }).flush(paginasEnlazablesDePrueba());
    await estable();
  }

  async function escribir(elementoCampo: HTMLInputElement, valor: string): Promise<void> {
    elementoCampo.value = valor;
    elementoCampo.dispatchEvent(new Event('input'));
    await estable();
  }

  async function clic(selector: string, dentro: Element = elemento()): Promise<void> {
    (dentro.querySelector(selector) as HTMLElement).click();
    await estable();
  }

  async function abrirSelector(selector: string, dentro: Element = elemento()): Promise<HTMLElement[]> {
    await clic(`${selector} .mat-mdc-select-trigger`, dentro);
    const panel = Array.from(document.querySelectorAll('.mat-mdc-select-panel')).at(-1);
    return Array.from(panel?.querySelectorAll('mat-option') ?? []) as HTMLElement[];
  }

  async function elegir(selector: string, textoOpcion: string, dentro: Element = elemento()): Promise<void> {
    const opciones = await abrirSelector(selector, dentro);
    opciones.find((opcion) => opcion.textContent?.trim() === textoOpcion)?.click();
    await estable();
  }

  async function cerrarSelector(): Promise<void> {
    (document.querySelector('.cdk-overlay-backdrop') as HTMLElement | null)?.click();
    await estable();
  }

  async function guardar(): Promise<void> {
    await clic('button[type="submit"]');
  }

  beforeEach(() => {
    guardados = [];
    recargas = 0;
    avisos = { toast: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: AvisosService, useValue: avisos }] });
    http = prepararHttpDePrueba();
  });

  afterEach(() => http.verify());

  it('carga lo guardado; una página en borrador lleva «No se muestra hasta publicarla» y la vista previa muestra el pie', async () => {
    await mostrar();
    expect(campo('[data-campo="nombre"]').value).toBe('Pollería Don Lucho');
    expect(campo('[data-campo="whatsapp"]').value).toBe('955501340');
    expect(todos('[data-fila-horario]')).toHaveLength(1);
    expect(texto('[data-cuenta-lista]')).toBe('Navegación · 2 de 6');
    expect(enlaces().map((enlace) => (enlace.querySelector('[data-campo="etiqueta"]') as HTMLInputElement).value)).toEqual(['Carta', 'Locales']);
    expect(enlaces()[0].querySelector('[data-nota]')).toBeNull();
    expect(enlaces()[1].querySelector('[data-nota="no-publicada"] span')?.textContent?.trim()).toBe('No se muestra hasta publicarla.');
    expect(texto('[data-vista-previa-marco] .nombre-grande')).toBe('Pollería Don Lucho');
    expect(buscar('[data-vista-previa-marco] .lienzo')?.hasAttribute('inert')).toBe(true);
    expect(fixture.componentInstance.tieneCambios()).toBe(false);
  });

  it('«Guardar cambios» envía el marco sin vacíos, WhatsApp sin espacios y sin el texto que repite el título de la página', async () => {
    await mostrar();
    await escribir(campo('[data-campo="whatsapp"]'), '955 501 340');
    await escribir(campo('[data-campo="frase"]'), '  ');
    expect(fixture.componentInstance.tieneCambios()).toBe(true);
    await guardar();

    const pedido = http.expectOne({ method: 'PUT', url: URL_MARCO });
    expect(pedido.request.body).toEqual({
      nombre: 'Pollería Don Lucho',
      contacto: { telefono: '01 555 0134', whatsapp: '955501340' },
      horario: [{ dias: 'Lunes a jueves', horas: '12:00 a 23:00' }],
      redes: { facebook: 'https://facebook.com/donlucho' },
      navegacion: [{ pagina_id: PORTADA_ID, ancla: 'carta', etiqueta: 'Carta' }, { pagina_id: LOCALES_ID }],
      legales: { libro_reclamaciones: { pagina_id: RECLAMOS_ID } },
      razon_social: 'Inversiones Don Lucho S.A.C.',
      version: 2,
    });
    pedido.flush(respuestaSitio({ version: 3, marco: marcoDePrueba() }));
    await estable();
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Cabecera y pie guardados');
    expect(guardados.map((sitio) => sitio.version)).toEqual([3]);
    expect(fixture.componentInstance.tieneCambios()).toBe(false);
  });

  it('el selector «Sección» ofrece las anclas de la página; la página sin anclas muestra la ayuda', async () => {
    await mostrar();
    const opciones = await abrirSelector('[data-campo="seccion"]', enlaces()[0]);
    expect(opciones.map((opcion) => opcion.textContent?.trim())).toEqual(['Toda la página', '#carta · texto · Nuestra carta', '#contacto · mapa']);
    await cerrarSelector();
    expect(enlaces()[1].querySelector('[data-ayuda="sin-anclas"]')?.textContent?.trim()).toBe(
      'Esta página no tiene secciones con ancla; se agregan en el editor de páginas.',
    );
  });

  it('elegir una sección exige el texto del enlace y no guarda sin él', async () => {
    await mostrar();
    await escribir(enlaces()[0].querySelector('[data-campo="etiqueta"]') as HTMLInputElement, '');
    await guardar();
    expect(enlaces()[0].querySelector('mat-error')?.textContent?.trim()).toBe('Este campo es obligatorio.');
    http.expectNone({ method: 'PUT', url: URL_MARCO });
  });

  it('un enlace nuevo no ofrece el par página y sección ya elegido', async () => {
    await mostrar();
    await clic('[data-accion="agregar-enlace"]');
    expect(enlaces()).toHaveLength(3);
    await elegir('[data-campo="pagina"]', 'Inicio', enlaces()[2]);
    const opciones = await abrirSelector('[data-campo="seccion"]', enlaces()[2]);
    expect(opciones.map((opcion) => [opcion.textContent?.trim(), opcion.getAttribute('aria-disabled')])).toEqual([
      ['Toda la página', 'false'],
      ['#carta · texto · Nuestra carta', 'true'],
      ['#contacto · mapa', 'false'],
    ]);
    await cerrarSelector();
  });

  it('«Subir» reordena la navegación', async () => {
    await mostrar();
    await clic('[data-accion="subir-item"]', enlaces()[1]);
    await guardar();
    const pedido = http.expectOne({ method: 'PUT', url: URL_MARCO });
    expect((pedido.request.body as { navegacion: { pagina_id: string }[] }).navegacion.map((enlace) => enlace.pagina_id)).toEqual([LOCALES_ID, PORTADA_ID]);
    pedido.flush(respuestaSitio());
    await estable();
  });

  it('«Otra dirección» muestra el campo de URL; sin https:// lo marca y no guarda', async () => {
    await mostrar();
    await elegir('[data-campo="legales-privacidad"]', 'Otra dirección');
    await escribir(campo('[data-campo="url-privacidad"]'), 'http://privacidad.donlucho.pe');
    await guardar();
    expect(texto('[data-enlace-legal="privacidad"] mat-error')).toBe('Use una dirección que empiece con https://.');
    http.expectNone({ method: 'PUT', url: URL_MARCO });

    await escribir(campo('[data-campo="url-privacidad"]'), 'https://privacidad.donlucho.pe');
    await guardar();
    const pedido = http.expectOne({ method: 'PUT', url: URL_MARCO });
    expect((pedido.request.body as { legales: unknown }).legales).toEqual({
      libro_reclamaciones: { pagina_id: RECLAMOS_ID },
      privacidad: { url: 'https://privacidad.donlucho.pe' },
    });
    pedido.flush(respuestaSitio());
    await estable();
  });

  it('WhatsApp que no empieza en 9 y una red con otro dominio se marcan sin llamar a la API', async () => {
    await mostrar();
    await escribir(campo('[data-campo="whatsapp"]'), '812345678');
    await escribir(campo('[data-campo="instagram"]'), 'https://facebook.com/donlucho');
    await guardar();
    expect(todos('mat-error').map((error) => error.textContent?.trim())).toEqual([
      'Use un celular de 9 dígitos que empiece en 9.',
      'Use la dirección https:// de la red.',
    ]);
    http.expectNone({ method: 'PUT', url: URL_MARCO });
  });

  it('MARCO_INVALIDO marca el campo que señala la API', async () => {
    await mostrar();
    await escribir(campo('[data-campo="nombre"]'), 'Don Lucho');
    await guardar();
    http
      .expectOne(URL_MARCO)
      .flush(
        { codigo: 'MARCO_INVALIDO', mensaje: 'Marco del sitio, navegacion/0/ancla: la página no tiene una sección con esa ancla', campo: 'navegacion/0/ancla' },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    await estable();
    expect(texto('[data-error="marco"]')).toBe('Revise el campo marcado de la cabecera y el pie.');
    expect(enlaces()[0].querySelector('mat-error')?.textContent?.trim()).toBe('Revise este campo.');
  });

  it('TR-RNF-008: con una versión vieja ofrece «Recargar»', async () => {
    await mostrar();
    await escribir(campo('[data-campo="nombre"]'), 'Don Lucho');
    await guardar();
    http.expectOne(URL_MARCO).flush({ codigo: 'CONFLICTO_VERSION' }, { status: 409, statusText: 'Conflict' });
    await estable();
    expect(texto('[data-error="marco"]')).toContain('Otro usuario modificó el sitio; recargue.');
    await clic('[data-accion="recargar"]');
    expect(recargas).toBe(1);
  });

  it('un sitio sin configurar exige el nombre', async () => {
    await mostrar({ navegacion: [], legales: {} });
    expect(enlaces()).toHaveLength(0);
    await guardar();
    expect(texto('mat-error')).toBe('Este campo es obligatorio.');
    http.expectNone({ method: 'PUT', url: URL_MARCO });
  });

  it('sin plat.sitio.configurar todo está deshabilitado y no hay «Guardar cambios» ni botones de lista', async () => {
    await mostrar(marcoDePrueba(), false);
    expect(campo('[data-campo="nombre"]').disabled).toBe(true);
    expect(buscar('[data-campo="seccion"]')?.getAttribute('aria-disabled')).toBe('true');
    expect(buscar('button[type="submit"]')).toBeNull();
    expect(buscar('[data-accion="agregar-enlace"]')).toBeNull();
    expect(buscar('[data-accion="agregar-fila"]')).toBeNull();
    expect(buscar('[data-accion="arrastrar"]')).toBeNull();
  });
});
