import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AvisosService } from '@vitrina/shared/ui';
import { vi } from 'vitest';
import { ArchivoCargaDoble, usarArchivoCargaDoble } from '../../../testing/archivo-carga-doble';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { LOGO_ID, respuestaSitio, SITIO_ID, sitioDePrueba } from '../../../testing/sitio-de-prueba';
import type { Sitio } from '../../models/sitio';
import { SeccionMarcaComponent } from './seccion-marca.component';

const URL_MARCA = `${API_URL}/cms/sitios/${SITIO_ID}/marca`;
const URL_LOGO_FIRMADA = 'https://almacen.test/logo-nuevo.png';
const POCO_CONTRASTE = '#f5a623';

describe('SeccionMarcaComponent (spec 83b)', () => {
  let fixture: ComponentFixture<SeccionMarcaComponent>;
  let http: HttpTestingController;
  let avisos: { toast: ReturnType<typeof vi.fn> };
  let guardados: Sitio[];
  let recargas: number;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const campo = (nombre: string) => buscar(`[data-campo="${nombre}"]`) as HTMLInputElement;
  const previa = (selector: string) => buscar(`[data-vista-previa] ${selector}`) as HTMLElement;
  const zonas = () => fixture.debugElement.queryAll(By.directive(ArchivoCargaDoble)).map((zona) => zona.componentInstance as ArchivoCargaDoble);

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await fixture.whenStable();
  }

  async function mostrar(sitio: Sitio = sitioDePrueba(), editable = true): Promise<void> {
    fixture = TestBed.createComponent(SeccionMarcaComponent);
    fixture.componentRef.setInput('sitio', sitio);
    fixture.componentRef.setInput('editable', editable);
    fixture.componentInstance.guardado.subscribe((guardado) => guardados.push(guardado));
    fixture.componentInstance.recargar.subscribe(() => recargas++);
    await estable();
  }

  async function escribir(nombre: string, valor: string): Promise<void> {
    campo(nombre).value = valor;
    campo(nombre).dispatchEvent(new Event('input'));
    await estable();
  }

  async function guardar(): Promise<void> {
    (buscar('button[type="submit"]') as HTMLButtonElement).click();
    await estable();
  }

  beforeEach(() => {
    guardados = [];
    recargas = 0;
    avisos = { toast: vi.fn() };
    usarArchivoCargaDoble();
    TestBed.configureTestingModule({ providers: [{ provide: AvisosService, useValue: avisos }] });
    http = prepararHttpDePrueba();
  });

  afterEach(() => http.verify());

  it('carga los valores guardados y la vista previa con ellos', async () => {
    await mostrar();
    expect(campo('colorPrimario').value).toBe('#047857');
    expect(campo('colorSecundario').value).toBe('#065f46');
    expect(previa('[data-previa-boton]').style.backgroundColor).toBe('rgb(4, 120, 87)');
    expect(buscar('[data-vista-previa]')?.getAttribute('style')).toContain('Roboto');
    expect(fixture.componentInstance.tieneCambios()).toBe(false);
  });

  it('la vista previa cambia de color al editar, sin guardar; un color a medias no la cambia', async () => {
    await mostrar();
    await escribir('colorPrimario', '#c0392b');
    expect(previa('[data-previa-boton]').style.backgroundColor).toBe('rgb(192, 57, 43)');
    expect(previa('[data-previa-titulo]').style.color).toBe('rgb(192, 57, 43)');

    await escribir('colorPrimario', '#c03');
    expect(previa('[data-previa-boton]').style.backgroundColor).toBe('rgb(192, 57, 43)');
    expect(texto('[data-error="colorPrimario"]')).toContain('#rrggbb');
  });

  it('el selector nativo y el campo de texto muestran el mismo color', async () => {
    await mostrar();
    const selector = buscar('[data-selector="colorSecundario"]') as HTMLInputElement;
    selector.value = '#7a1f12';
    selector.dispatchEvent(new Event('input'));
    await estable();
    expect(campo('colorSecundario').value).toBe('#7a1f12');
    expect(previa('[data-previa-franja]').style.backgroundColor).toBe('rgb(122, 31, 18)');
  });

  it('un primario con menos de 4,5:1 contra blanco muestra la advertencia en vivo', async () => {
    await mostrar();
    expect(buscar('[data-advertencia="contraste"]')).toBeNull();
    await escribir('colorPrimario', POCO_CONTRASTE);
    expect(texto('[data-advertencia="contraste"] span')).toBe(
      'Contraste 2,0:1 sobre fondo blanco. Los enlaces y títulos en este color pueden leerse mal; los botones usarán el texto más legible.',
    );
    expect(previa('[data-previa-boton]').style.color).toBe('rgb(0, 0, 0)');
  });

  it('subir un logo no cambia el sitio hasta «Guardar cambios»: queda pendiente y se ve en la vista previa', async () => {
    await mostrar();
    zonas()[0].disponible.emit({ archivoId: LOGO_ID } as never);
    await estable();
    http.expectOne((pedido) => pedido.url === `${API_URL}/archivos/${LOGO_ID}/descarga`).flush({ url: URL_LOGO_FIRMADA, expira_en: '2026-12-06T16:00:00.000Z' });
    await estable();

    expect(texto('[data-archivo="logo"] [data-chip="pendiente"]')).toBe('Sin guardar');
    expect(previa('[data-previa-logo]').getAttribute('src')).toBe(URL_LOGO_FIRMADA);
    expect(fixture.componentInstance.tieneCambios()).toBe(true);
    expect(guardados).toEqual([]);

    await guardar();
    const pedido = http.expectOne({ method: 'PUT', url: URL_MARCA });
    expect(pedido.request.body).toEqual({
      logo_archivo_id: LOGO_ID,
      favicon_archivo_id: null,
      color_primario: '#047857',
      color_secundario: '#065f46',
      tipografia: 'Roboto',
      version: 2,
    });
    pedido.flush({ sitio: respuestaSitio({ version: 3 }), advertencias: [] });
    await estable();
    expect(guardados.map((sitio) => sitio.version)).toEqual([3]);
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Marca guardada');
  });

  it('«Quitar» el logo guardado también es un cambio pendiente', async () => {
    const conLogo = sitioDePrueba({ marca: { ...sitioDePrueba().marca, logoArchivoId: LOGO_ID, logoUrl: URL_LOGO_FIRMADA } });
    await mostrar(conLogo);
    (buscar('[data-archivo="logo"] [data-accion="quitar"]') as HTMLButtonElement).click();
    await estable();

    expect(texto('[data-archivo="logo"] [data-chip="por-quitar"]')).toBe('Se quitará al guardar');
    expect(previa('[data-previa-sin-logo]')).not.toBeNull();
    expect(fixture.componentInstance.tieneCambios()).toBe(true);
  });

  it('al guardar con poco contraste muestra la advertencia de la API', async () => {
    await mostrar();
    await escribir('colorPrimario', POCO_CONTRASTE);
    await guardar();
    http.expectOne(URL_MARCA).flush({
      sitio: respuestaSitio({ version: 3, marca: { ...respuestaSitio().marca, color_primario: POCO_CONTRASTE } }),
      advertencias: [{ codigo: 'CONTRASTE_BAJO', campo: 'color_primario', color: POCO_CONTRASTE, contraste: 1.97 }],
    });
    await estable();

    expect(texto('[data-advertencia="api"]')).toContain('Se guardó con una advertencia. Contraste 2,0:1 sobre fondo blanco.');
  });

  it('TR-RNF-008: con una versión vieja muestra «Otro usuario modificó el sitio; recargue» y «Recargar» pide el sitio', async () => {
    await mostrar();
    await escribir('colorPrimario', '#123456');
    await guardar();
    http.expectOne(URL_MARCA).flush({ codigo: 'CONFLICTO_VERSION' }, { status: 409, statusText: 'Conflict' });
    await estable();

    expect(texto('[data-error="marca"]')).toContain('Otro usuario modificó el sitio; recargue.');
    (buscar('[data-accion="recargar"]') as HTMLButtonElement).click();
    expect(recargas).toBe(1);

    fixture.componentRef.setInput('sitio', sitioDePrueba({ version: 5, marca: { ...sitioDePrueba().marca, colorPrimario: '#0f766e' } }));
    await estable();
    expect(campo('colorPrimario').value).toBe('#0f766e');
    expect(buscar('[data-error="marca"]')).toBeNull();
    expect(fixture.componentInstance.tieneCambios()).toBe(false);
  });

  it('MARCA_INVALIDA se muestra con su mensaje en español', async () => {
    await mostrar();
    await escribir('colorPrimario', '#123456');
    await guardar();
    http.expectOne(URL_MARCA).flush({ codigo: 'MARCA_INVALIDA' }, { status: 422, statusText: 'Unprocessable Entity' });
    await estable();
    expect(texto('[data-error="marca"]')).toBe('Revise los colores (#rrggbb), la tipografía y los archivos de la marca.');
    expect(buscar('[data-accion="recargar"]')).toBeNull();
  });

  it('«Descartar» vuelve a los valores guardados', async () => {
    await mostrar();
    await escribir('colorPrimario', '#123456');
    (buscar('vit-acciones-formulario button[type="button"]') as HTMLButtonElement).click();
    await estable();
    expect(campo('colorPrimario').value).toBe('#047857');
    expect(fixture.componentInstance.tieneCambios()).toBe(false);
  });

  it('sin plat.sitio.configurar la marca está deshabilitada, sin zonas de carga ni botones; la vista previa sí se ve', async () => {
    await mostrar(sitioDePrueba(), false);
    expect(campo('colorPrimario').disabled).toBe(true);
    expect((buscar('[data-selector="colorPrimario"]') as HTMLInputElement).disabled).toBe(true);
    expect(zonas()).toHaveLength(0);
    expect(buscar('button[type="submit"]')).toBeNull();
    expect(buscar('[data-vista-previa]')).not.toBeNull();
  });
});
