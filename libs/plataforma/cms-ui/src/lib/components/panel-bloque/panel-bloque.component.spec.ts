import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { ArchivoCargaDoble, usarArchivoCargaDoble } from '../../../testing/archivo-carga-doble';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { By } from '@angular/platform-browser';
import { usarMapaDoble } from '../../../testing/mapa-doble';
import { IMAGEN_ID, PAGINA_ID, TIPO_SUCURSALES } from '../../../testing/pagina-de-prueba';
import type { TipoBloque } from '../../models/pagina';
import { ImagenesPaginaService } from '../../services/imagenes-pagina.service';
import { CampoImagenComponent } from '../campo-imagen/campo-imagen.component';
import { PanelBloqueComponent, type BloqueDelPanel, type DatosPanelBloque } from './panel-bloque.component';

const TIPO_CON_LISTA: TipoBloque = {
  codigo: 'plat.horarios',
  nombre: 'Horarios',
  dinamico: true,
  esquema: { type: 'object', properties: { dias: { type: 'array', title: 'Días' }, nota: { type: 'string', title: 'Nota' } } },
};

const COLORES = { primario: '#a63a12', secundario: '#2b2118' };

describe('PanelBloqueComponent (spec 84b)', () => {
  let fixture: ComponentFixture<PanelBloqueComponent>;
  let http: HttpTestingController;
  let cerrar: ReturnType<typeof vi.fn>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const aceptar = () => buscar('button[type="submit"]') as HTMLButtonElement;

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await fixture.whenStable();
  }

  async function abrir(bloque?: BloqueDelPanel, anclasOcupadas: readonly string[] = []): Promise<void> {
    cerrar = vi.fn();
    TestBed.configureTestingModule({
      imports: [PanelBloqueComponent],
      providers: [
        ImagenesPaginaService,
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        {
          provide: MAT_DIALOG_DATA,
          useFactory: (): DatosPanelBloque => ({
            paginaId: PAGINA_ID,
            tiposDinamicos: [TIPO_SUCURSALES, TIPO_CON_LISTA],
            anclasOcupadas,
            colores: COLORES,
            imagenes: TestBed.inject(ImagenesPaginaService),
            bloque,
          }),
        },
      ],
    });
    usarArchivoCargaDoble(CampoImagenComponent);
    usarMapaDoble();
    http = prepararHttpDePrueba();
    fixture = TestBed.createComponent(PanelBloqueComponent);
    await estable();
  }

  async function escribir(campo: string, valor: string): Promise<void> {
    const entrada = buscar(`[data-campo="${campo}"]`) as HTMLInputElement | HTMLTextAreaElement;
    entrada.value = valor;
    entrada.dispatchEvent(new Event('input'));
    await estable();
  }

  async function elegirTipo(tipo: string): Promise<void> {
    (buscar(`[data-tipo="${tipo}"]`) as HTMLButtonElement).click();
    await estable();
  }

  /** «Aceptar» siempre está habilitado (84e): con algo inválido marca los errores y no cierra. */
  async function noAcepta(): Promise<void> {
    aceptar().click();
    await estable();
    expect(cerrar).not.toHaveBeenCalled();
  }

  async function acepta(): Promise<void> {
    aceptar().click();
    await estable();
    expect(cerrar).toHaveBeenCalled();
    cerrar.mockClear();
  }

  afterEach(() => http.match(() => true));

  it('un «Mapa» nuevo sin marcador no se acepta: latitud y longitud marcan que son obligatorias (spec 84g)', async () => {
    await abrir();
    await elegirTipo('mapa');
    await escribir('direccion', 'Av. La Mar 1234');
    await noAcepta();
    for (const campo of ['latitud', 'longitud']) {
      const error = buscar(`[data-campo="${campo}"]`)?.closest('mat-form-field')?.querySelector('mat-error');
      expect(error?.textContent?.trim()).toBe('Este campo es obligatorio.');
    }
    expect(buscar('[data-selector-mapa]')).not.toBeNull();
  });

  it('«Agregar bloque» muestra primero los tipos, con los del producto marcados', async () => {
    await abrir();
    expect(texto('vit-panel-lateral h2')).toBe('Agregar bloque');
    expect(texto('[data-tipo="hero"]')).toContain('Encabezado destacado');
    expect(texto('[data-tipo="plat.sucursales"]')).toContain('Sucursales');
    expect(buscar('[data-tipo="plat.sucursales"] [data-chip="del-producto"]')?.textContent).toContain('Del producto');
    expect(buscar('[data-tipo="hero"] [data-chip="del-producto"]')).toBeNull();
  });

  it('TR-CA-294: «Sucursales» abre el formulario del esquema y devuelve su contenido', async () => {
    await abrir();
    await elegirTipo('plat.sucursales');
    expect(texto('vit-panel-lateral h2')).toBe('Sucursales');
    expect(buscar('[data-campo="mostrar_telefono"]')).not.toBeNull();

    (buscar('[data-campo="mostrar_telefono"] input') as HTMLInputElement).click();
    await estable();
    aceptar().click();
    await estable();

    expect(cerrar).toHaveBeenCalledWith({ tipo: 'plat.sucursales', contenido: { mostrar_telefono: true, mostrar_mapa: false }, fondo: 'ninguno' });
  });

  it('una propiedad que no es de primer nivel se avisa y conserva su valor', async () => {
    await abrir({ tipo: 'plat.horarios', contenido: { dias: ['lunes'], nota: 'Feriados cerrado' } });
    expect(texto('[data-no-editable="dias"]')).toContain('Este campo no se puede editar aquí');
    aceptar().click();
    await estable();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'plat.horarios', contenido: { dias: ['lunes'], nota: 'Feriados cerrado' }, fondo: 'ninguno' });
  });

  it('«Aceptar» con el formulario inválido no cierra el panel', async () => {
    await abrir();
    await elegirTipo('texto');
    await noAcepta();
    await escribir('cuerpo', 'Atendemos de **lunes** a sábado.');
    await acepta();
    expect(texto('[data-contador]')).toBe('32 de 10000');
  });

  it('un texto con HTML muestra el error y no deja aceptar', async () => {
    await abrir();
    await elegirTipo('texto');
    await escribir('cuerpo', '<script>alert(1)</script>');
    (buscar('[data-campo="cuerpo"]') as HTMLElement).dispatchEvent(new Event('blur'));
    await estable();
    expect(texto('[data-error="cuerpo"]')).toBe('No use etiquetas HTML: el formato va con Markdown.');
    await noAcepta();
  });

  it('«Editar» abre directo el formulario del tipo con su contenido', async () => {
    await abrir({ tipo: 'hero', contenido: { titulo: 'Pollo a la brasa' } });
    expect(texto('vit-panel-lateral h2')).toBe('Encabezado destacado');
    expect((buscar('[data-campo="titulo"]') as HTMLInputElement).value).toBe('Pollo a la brasa');
    await escribir('titulo', 'Pollo a la leña');
    aceptar().click();
    await estable();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: { titulo: 'Pollo a la leña' }, fondo: 'suave' });
  });

  it('una imagen sin texto alternativo invalida el formulario', async () => {
    await abrir({ tipo: 'hero', contenido: { titulo: 'X', imagen: { archivo_id: IMAGEN_ID, alt: '' } } });
    await noAcepta();
    await escribir('alt', 'Fachada del local');
    await acepta();
  });

  it('una imagen subida se ve en miniatura y pide su texto alternativo', async () => {
    const NUEVA = '0193f3a0-0000-7000-8000-000000000a09';
    await abrir({ tipo: 'hero', contenido: { titulo: 'X' } });
    const zona = fixture.debugElement.query(By.directive(ArchivoCargaDoble)).componentInstance as ArchivoCargaDoble;
    expect(zona.categoria()).toBe('CMS_IMAGEN');
    expect(zona.entidadTipo()).toBe('CMS_PAGINA');
    expect(zona.entidadId()).toBe(PAGINA_ID);

    zona.disponible.emit({ archivoId: NUEVA, numero: 1 });
    await estable();
    http.expectOne((pedido) => pedido.url === `${API_URL}/archivos/${NUEVA}/descarga`).flush({ url: 'https://archivos.test/nueva.webp', expira_en: null });
    await estable();

    expect(buscar('[data-miniatura]')?.getAttribute('src')).toBe('https://archivos.test/nueva.webp');
    expect(fixture.debugElement.query(By.directive(ArchivoCargaDoble))).toBeNull();
    (buscar('[data-accion="cambiar-imagen"]') as HTMLButtonElement).click();
    await estable();
    expect(fixture.debugElement.query(By.directive(ArchivoCargaDoble))).not.toBeNull();
    await noAcepta();
    await escribir('alt', 'Fachada');
    aceptar().click();
    await estable();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: { titulo: 'X', imagen: { archivo_id: NUEVA, alt: 'Fachada' } }, fondo: 'suave' });
  });

  it('un enlace con javascript: no es válido', async () => {
    await abrir({ tipo: 'llamada_accion', contenido: { titulo: 'Reserve', accion: { texto: 'Llamar', enlace: '' } } });
    await escribir('accion-enlace', 'javascript:alert(1)');
    await noAcepta();
    await escribir('accion-enlace', 'tel:015550134');
    await acepta();
  });

  it('galería: «Agregar imagen», «Subir» y «Quitar» cambian la lista', async () => {
    await abrir({ tipo: 'galeria', contenido: { imagenes: [{ archivo_id: IMAGEN_ID, alt: 'Salón' }] } });
    expect(texto('[data-cuenta-lista]')).toBe('Imágenes · 1 de 24');
    (buscar('[data-accion="agregar-item"]') as HTMLButtonElement).click();
    await estable();
    expect(texto('[data-cuenta-lista]')).toBe('Imágenes · 2 de 24');
    await noAcepta();

    const items = elemento().querySelectorAll('[data-item]');
    expect((items[0].querySelector('[data-accion="subir-item"]') as HTMLButtonElement).disabled).toBe(true);
    (items[1].querySelector('[data-accion="quitar-item"]') as HTMLButtonElement).click();
    await estable();
    expect(texto('[data-cuenta-lista]')).toBe('Imágenes · 1 de 24');
    await acepta();
  });

  it('«Cancelar» cierra sin resultado', async () => {
    await abrir();
    (buscar('[data-accion="cancelar"]') as HTMLButtonElement).click();
    expect(cerrar).toHaveBeenCalledWith();
  });

  describe('movimiento (spec 84c)', () => {
    const capa = (alt: string) => ({ imagen: { archivo_id: IMAGEN_ID, alt }, titulo: 'El pollo' });
    const secuencia = (capas: unknown[]) => ({ titulo: 'Así se arma', base: { archivo_id: IMAGEN_ID, alt: 'Plato vacío' }, capas });

    async function opcionesDeAnimacion(): Promise<string[]> {
      (buscar('[data-campo="animacion"] .mat-mdc-select-trigger') as HTMLElement).click();
      await estable();
      const opciones = Array.from(document.querySelectorAll('mat-option')).map((opcion) => opcion.textContent?.trim() ?? '');
      (document.querySelector('.cdk-overlay-backdrop') as HTMLElement | null)?.click();
      await estable();
      return opciones;
    }

    it('el encabezado destacado ofrece «Ninguna» y «Parallax»', async () => {
      await abrir({ tipo: 'hero', contenido: { titulo: 'Pollo a la brasa' } });
      expect(await opcionesDeAnimacion()).toEqual(['Ninguna', 'Parallax']);
    });

    it.each([
      ['texto', { cuerpo: 'Hola' }],
      ['servicios', { items: [{ nombre: 'Delivery' }] }],
      ['testimonios', { items: [{ autor: 'Ana', cita: 'Rico' }] }],
      ['mapa', { direccion: 'Av. La Mar 1234', latitud: -12, longitud: -77, zoom: 16 }],
      ['llamada_accion', { titulo: 'Pida ya', accion: { texto: 'Pedir', enlace: '/carta' } }],
      ['galeria', { imagenes: [{ archivo_id: IMAGEN_ID, alt: 'Salón' }] }],
    ])('%s ofrece «Ninguna» y «Aparecer»', async (tipo, contenido) => {
      await abrir({ tipo, contenido });
      expect(await opcionesDeAnimacion()).toEqual(['Ninguna', 'Aparecer']);
    });

    it('la animación elegida viaja en el contenido; «Ninguna» no se guarda', async () => {
      await abrir({ tipo: 'hero', contenido: { titulo: 'Pollo', animacion: 'parallax' } });
      aceptar().click();
      await estable();
      expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: { titulo: 'Pollo', animacion: 'parallax' }, fondo: 'suave' });
    });

    it('la galería lateral oculta «Animación» y pide al menos 3 imágenes', async () => {
      await abrir({ tipo: 'galeria', contenido: { imagenes: [{ archivo_id: IMAGEN_ID, alt: 'Salón' }], disposicion: 'lateral' } });
      expect(buscar('[data-campo="animacion"]')).toBeNull();
      expect(texto('[data-error="imagenes-lateral"]')).toBe('Con disposición lateral use al menos 3 imágenes.');
      await noAcepta();
    });

    it('el selector de tipo ofrece «Secuencia por pasos» y «Cinta de frases»', async () => {
      await abrir();
      expect(texto('[data-tipo="secuencia"]')).toContain('Secuencia por pasos');
      expect(texto('[data-tipo="cinta"]')).toContain('Cinta de frases');
    });

    it('secuencia: explica las imágenes y vacía no deja aceptar', async () => {
      await abrir();
      await elegirTipo('secuencia');
      expect(texto('[data-ayuda="secuencia"]')).toContain('Recomendado: 1000 × 1000 px.');
      await noAcepta();
    });

    it('secuencia: con menos de 2 capas no deja aceptar', async () => {
      await abrir({ tipo: 'secuencia', contenido: secuencia([capa('Papas'), capa('Pollo')]) });
      await acepta();

      (buscar('[data-item] [data-accion="quitar-item"]') as HTMLButtonElement).click();
      await estable();
      expect(texto('[data-error="capas"]')).toBe('Use al menos 2 capas.');
      await noAcepta();
    });

    it('secuencia: una capa sin texto alternativo no deja aceptar', async () => {
      await abrir({ tipo: 'secuencia', contenido: secuencia([capa('Papas'), capa('')]) });
      await noAcepta();
    });

    it('cinta: abre con dos frases vacías y acepta cuando se escriben', async () => {
      await abrir();
      await elegirTipo('cinta');
      expect(elemento().querySelectorAll('[data-campo="frase"]')).toHaveLength(2);
      await noAcepta();
      const [primera, segunda] = Array.from(elemento().querySelectorAll('[data-campo="frase"]')) as HTMLInputElement[];
      for (const [entrada, valor] of [[primera, 'Leña de algarrobo'], [segunda, 'Desde 1998']] as const) {
        entrada.value = valor;
        entrada.dispatchEvent(new Event('input'));
      }
      await estable();
      aceptar().click();
      await estable();
      expect(cerrar).toHaveBeenCalledWith({ tipo: 'cinta', contenido: { frases: ['Leña de algarrobo', 'Desde 1998'] }, fondo: 'primario' });
    });
  });

  describe('ancla (spec 84d)', () => {
    const hero = { tipo: 'hero', contenido: { titulo: 'Pollo a la brasa' } };

    async function escribirAncla(valor: string): Promise<void> {
      const campo = buscar('[data-campo="ancla"]') as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      campo.dispatchEvent(new Event('blur'));
      await estable();
    }

    it('muestra el campo con su ayuda y devuelve el ancla al aceptar', async () => {
      await abrir(hero);
      expect(texto('vit-campo-ancla mat-hint')).toBe('Para enlazar esta sección desde el menú del sitio, por ejemplo carta.');
      await escribirAncla('carta');
      aceptar().click();
      expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: expect.objectContaining({ titulo: 'Pollo a la brasa' }), ancla: 'carta', fondo: 'suave' });
    });

    it('carga el ancla del bloque y, vacía, no la devuelve', async () => {
      await abrir({ ...hero, ancla: 'inicio' });
      expect((buscar('[data-campo="ancla"]') as HTMLInputElement).value).toBe('inicio');
      await escribirAncla('');
      aceptar().click();
      expect(cerrar.mock.calls[0][0]).not.toHaveProperty('ancla');
    });

    it('repetida en la página o con mayúsculas o espacios marca el error y no deja aceptar', async () => {
      await abrir(hero, ['contacto']);
      await escribirAncla('contacto');
      expect(texto('[data-error="ancla"]')).toBe('Otro bloque de esta página ya usa #contacto.');
      await noAcepta();
      await escribirAncla('la carta');
      expect(texto('[data-error="ancla"]')).toBe('Use minúsculas, números y guiones, sin espacios ni guion al inicio o al final.');
      await escribirAncla('Carta');
      await noAcepta();
    });
  });

  describe('ítems plegables (spec 84e)', () => {
    const capa = (titulo: string) => ({ imagen: { archivo_id: IMAGEN_ID, alt: 'Capa' }, titulo });
    const secuencia = (capas: unknown[]) => ({ titulo: 'Así se arma', base: { archivo_id: IMAGEN_ID, alt: 'Plato vacío' }, capas });
    const items = () => Array.from(elemento().querySelectorAll('[data-item]')) as HTMLElement[];
    const disparador = (item: HTMLElement) => item.querySelector('.disparador') as HTMLButtonElement;
    const expandido = (item: HTMLElement) => disparador(item).getAttribute('aria-expanded') === 'true';
    const cabecera = (item: HTMLElement) => disparador(item).textContent?.replace(/\s+/g, ' ').trim();

    it('una secuencia con 4 capas abre con todas contraídas, cada una con «Capa N», su título, miniatura y botones', async () => {
      await abrir({ tipo: 'secuencia', contenido: secuencia([capa('Papas'), capa('Pollo'), capa('Ensalada'), capa('Cremas')]) });
      expect(items()).toHaveLength(4);
      expect(items().map(expandido)).toEqual([false, false, false, false]);
      expect(cabecera(items()[1])).toBe('layers Capa 2 Pollo');
      expect(items()[0].querySelector('[data-miniatura-item]')).not.toBeNull();
      expect(items()[3].querySelectorAll('.fin [data-accion]')).toHaveLength(3);
      expect(items()[0].getAttribute('role')).toBeNull();
      expect(items()[0].querySelector('[role="heading"]')?.getAttribute('aria-level')).toBe('3');
    });

    it('cada capa se abre por separado y «Agregar capa» abre la nueva', async () => {
      await abrir({ tipo: 'secuencia', contenido: secuencia([capa('Papas'), capa('Pollo')]) });
      disparador(items()[0]).click();
      await estable();
      expect(items().map(expandido)).toEqual([true, false]);
      (buscar('[data-accion="agregar-item"]') as HTMLButtonElement).click();
      await estable();
      expect(items().map(expandido)).toEqual([true, false, true]);
    });

    it('una capa contraída con el título vacío se expande al aceptar y muestra el error', async () => {
      await abrir({ tipo: 'secuencia', contenido: secuencia([capa('Papas'), capa('')]) });
      expect(items().map(expandido)).toEqual([false, false]);
      await noAcepta();
      expect(items().map(expandido)).toEqual([false, true]);
      expect(items()[1].querySelector('mat-error')?.textContent?.trim()).not.toBe('');
    });

    it('testimonios: contraídos con «Testimonio N» y el autor; el inválido se expande al aceptar', async () => {
      await abrir({ tipo: 'testimonios', contenido: { items: [{ autor: 'Ana', cita: 'Rico' }, { autor: 'Luis', cita: '' }] } });
      expect(items().map(expandido)).toEqual([false, false]);
      expect(cabecera(items()[0])).toBe('format_quote Testimonio 1 Ana');
      await noAcepta();
      expect(items().map(expandido)).toEqual([false, true]);
    });

    it('servicios: contraídos con «Servicio N» y el nombre, sin miniatura; el nuevo se abre', async () => {
      await abrir({ tipo: 'servicios', contenido: { items: [{ nombre: 'Delivery' }] } });
      expect(cabecera(items()[0])).toBe('Servicio 1 Delivery');
      expect(items()[0].querySelector('[data-miniatura-item]')).toBeNull();
      expect(expandido(items()[0])).toBe(false);
      (buscar('[data-accion="agregar-item"]') as HTMLButtonElement).click();
      await estable();
      expect(items().map(expandido)).toEqual([false, true]);
    });
  });

  describe('apariencia (spec 84e)', () => {
    const hero = { tipo: 'hero', contenido: { titulo: 'Pollo a la brasa' } };
    const texto84e = { tipo: 'texto', contenido: { cuerpo: 'Desde 1998' } };
    const muestra = (opcion: string) => buscar(`[data-muestra="${opcion}"]`) as HTMLLabelElement;
    const radio = (opcion: string) => muestra(opcion).querySelector('input') as HTMLInputElement;
    const elegida = () => buscar('[data-muestra].elegida')?.getAttribute('data-muestra');

    async function elegir(opcion: string): Promise<void> {
      radio(opcion).click();
      await estable();
    }

    it('al final del panel, «Apariencia» lleva «Fondo» con cinco muestras y «Ancla»', async () => {
      await abrir(hero);
      const grupo = buscar('[data-grupo="apariencia"]') as HTMLFieldSetElement;
      expect(grupo.querySelector('legend')?.textContent?.trim()).toBe('Apariencia');
      expect(Array.from(grupo.querySelectorAll('[data-muestra]')).map((elemento) => elemento.textContent?.trim())).toEqual([
        'Ninguno',
        'check Suave',
        'Primario',
        'Secundario',
        'palette Otro',
      ]);
      expect(grupo.querySelector('vit-campo-ancla')).not.toBeNull();
      expect(grupo.nextElementSibling).toBeNull();
    });

    it('las muestras de la marca llevan sus colores reales', async () => {
      await abrir(hero);
      const fondoDe = (opcion: string) => (muestra(opcion).querySelector('.color') as HTMLElement).style.background;
      expect(fondoDe('primario')).toBe('rgb(166, 58, 18)');
      expect(fondoDe('secundario')).toBe('rgb(43, 33, 24)');
      expect(fondoDe('ninguno')).toBe('rgb(255, 255, 255)');
    });

    it('un hero sin fondo abre con «Suave» elegido y lo devuelve al aceptar', async () => {
      await abrir(hero);
      expect(elegida()).toBe('suave');
      expect(texto('[data-ayuda="fondo"]')).toBe('Si no elige otro, este bloque usa «Suave». Los colores son los de la marca del sitio.');
      aceptar().click();
      expect(cerrar.mock.calls[0][0].fondo).toBe('suave');
    });

    it('un texto con «Secundario» elegido devuelve fondo secundario', async () => {
      await abrir(texto84e);
      expect(elegida()).toBe('ninguno');
      await elegir('secundario');
      expect(elegida()).toBe('secundario');
      aceptar().click();
      expect(cerrar.mock.calls[0][0].fondo).toBe('secundario');
    });

    it('«Otro» muestra el selector con el color de la muestra anterior y devuelve el color en minúsculas', async () => {
      await abrir(texto84e);
      await elegir('primario');
      await elegir('otro');
      const campoColor = buscar('[data-campo="fondo-color"]') as HTMLInputElement;
      expect(campoColor.value).toBe('#a63a12');
      expect(buscar('[data-selector="fondo-color"]')).not.toBeNull();
      await escribir('fondo-color', '#1E3A5F');
      expect((muestra('otro').querySelector('.color') as HTMLElement).style.background).toBe('rgb(30, 58, 95)');
      aceptar().click();
      expect(cerrar.mock.calls[0][0].fondo).toBe('#1e3a5f');
    });

    it('un bloque con color propio abre con «Otro» y su color', async () => {
      await abrir({ ...texto84e, fondo: '#1e3a5f' });
      expect(elegida()).toBe('otro');
      expect((buscar('[data-campo="fondo-color"]') as HTMLInputElement).value).toBe('#1e3a5f');
    });

    it('un hex mal escrito marca el error y no deja aceptar; volver a una muestra de la marca lo libera', async () => {
      await abrir(texto84e);
      await elegir('otro');
      await escribir('fondo-color', '#12zz00');
      expect(texto('[data-error="fondo-color"]')).not.toBe('');
      await noAcepta();
      await elegir('suave');
      await acepta();
    });
  });
});
