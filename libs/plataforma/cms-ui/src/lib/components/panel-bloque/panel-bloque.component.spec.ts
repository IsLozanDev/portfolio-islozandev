import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { ArchivoCargaDoble, usarArchivoCargaDoble } from '../../../testing/archivo-carga-doble';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { By } from '@angular/platform-browser';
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
            imagenes: TestBed.inject(ImagenesPaginaService),
            bloque,
          }),
        },
      ],
    });
    usarArchivoCargaDoble(CampoImagenComponent);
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

  afterEach(() => http.match(() => true));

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

    expect(cerrar).toHaveBeenCalledWith({ tipo: 'plat.sucursales', contenido: { mostrar_telefono: true, mostrar_mapa: false } });
  });

  it('una propiedad que no es de primer nivel se avisa y conserva su valor', async () => {
    await abrir({ tipo: 'plat.horarios', contenido: { dias: ['lunes'], nota: 'Feriados cerrado' } });
    expect(texto('[data-no-editable="dias"]')).toContain('Este campo no se puede editar aquí');
    aceptar().click();
    await estable();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'plat.horarios', contenido: { dias: ['lunes'], nota: 'Feriados cerrado' } });
  });

  it('«Aceptar» está deshabilitado con el formulario inválido', async () => {
    await abrir();
    await elegirTipo('texto');
    expect(aceptar().disabled).toBe(true);
    await escribir('cuerpo', 'Atendemos de **lunes** a sábado.');
    expect(aceptar().disabled).toBe(false);
    expect(texto('[data-contador]')).toBe('32 de 10000');
  });

  it('un texto con HTML muestra el error y no deja aceptar', async () => {
    await abrir();
    await elegirTipo('texto');
    await escribir('cuerpo', '<script>alert(1)</script>');
    (buscar('[data-campo="cuerpo"]') as HTMLElement).dispatchEvent(new Event('blur'));
    await estable();
    expect(texto('[data-error="cuerpo"]')).toBe('No use etiquetas HTML: el formato va con Markdown.');
    expect(aceptar().disabled).toBe(true);
  });

  it('«Editar» abre directo el formulario del tipo con su contenido', async () => {
    await abrir({ tipo: 'hero', contenido: { titulo: 'Pollo a la brasa' } });
    expect(texto('vit-panel-lateral h2')).toBe('Encabezado destacado');
    expect((buscar('[data-campo="titulo"]') as HTMLInputElement).value).toBe('Pollo a la brasa');
    await escribir('titulo', 'Pollo a la leña');
    aceptar().click();
    await estable();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: { titulo: 'Pollo a la leña' } });
  });

  it('una imagen sin texto alternativo invalida el formulario', async () => {
    await abrir({ tipo: 'hero', contenido: { titulo: 'X', imagen: { archivo_id: IMAGEN_ID, alt: '' } } });
    expect(aceptar().disabled).toBe(true);
    await escribir('alt', 'Fachada del local');
    expect(aceptar().disabled).toBe(false);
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
    expect(aceptar().disabled).toBe(true);
    await escribir('alt', 'Fachada');
    aceptar().click();
    await estable();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: { titulo: 'X', imagen: { archivo_id: NUEVA, alt: 'Fachada' } } });
  });

  it('un enlace con javascript: no es válido', async () => {
    await abrir({ tipo: 'llamada_accion', contenido: { titulo: 'Reserve', accion: { texto: 'Llamar', enlace: '' } } });
    await escribir('accion-enlace', 'javascript:alert(1)');
    expect(aceptar().disabled).toBe(true);
    await escribir('accion-enlace', 'tel:015550134');
    expect(aceptar().disabled).toBe(false);
  });

  it('galería: «Agregar imagen», «Subir» y «Quitar» cambian la lista', async () => {
    await abrir({ tipo: 'galeria', contenido: { imagenes: [{ archivo_id: IMAGEN_ID, alt: 'Salón' }] } });
    expect(texto('[data-cuenta-lista]')).toBe('Imágenes · 1 de 24');
    (buscar('[data-accion="agregar-item"]') as HTMLButtonElement).click();
    await estable();
    expect(texto('[data-cuenta-lista]')).toBe('Imágenes · 2 de 24');
    expect(aceptar().disabled).toBe(true);

    const items = elemento().querySelectorAll('[data-item]');
    expect((items[0].querySelector('[data-accion="subir-item"]') as HTMLButtonElement).disabled).toBe(true);
    (items[1].querySelector('[data-accion="quitar-item"]') as HTMLButtonElement).click();
    await estable();
    expect(texto('[data-cuenta-lista]')).toBe('Imágenes · 1 de 24');
    expect(aceptar().disabled).toBe(false);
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
      expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: { titulo: 'Pollo', animacion: 'parallax' } });
    });

    it('la galería lateral oculta «Animación» y pide al menos 3 imágenes', async () => {
      await abrir({ tipo: 'galeria', contenido: { imagenes: [{ archivo_id: IMAGEN_ID, alt: 'Salón' }], disposicion: 'lateral' } });
      expect(buscar('[data-campo="animacion"]')).toBeNull();
      expect(texto('[data-error="imagenes-lateral"]')).toBe('Con disposición lateral use al menos 3 imágenes.');
      expect(aceptar().disabled).toBe(true);
    });

    it('el selector de tipo ofrece «Secuencia por pasos» y «Cinta de frases»', async () => {
      await abrir();
      expect(texto('[data-tipo="secuencia"]')).toContain('Secuencia por pasos');
      expect(texto('[data-tipo="cinta"]')).toContain('Cinta de frases');
    });

    it('secuencia: explica las imágenes y abre con «Aceptar» deshabilitado', async () => {
      await abrir();
      await elegirTipo('secuencia');
      expect(texto('[data-ayuda="secuencia"]')).toContain('Recomendado: 1000 × 1000 px.');
      expect(aceptar().disabled).toBe(true);
    });

    it('secuencia: «Aceptar» se deshabilita con menos de 2 capas', async () => {
      await abrir({ tipo: 'secuencia', contenido: secuencia([capa('Papas'), capa('Pollo')]) });
      expect(aceptar().disabled).toBe(false);

      (buscar('[data-item] [data-accion="quitar-item"]') as HTMLButtonElement).click();
      await estable();
      expect(texto('[data-error="capas"]')).toBe('Use al menos 2 capas.');
      expect(aceptar().disabled).toBe(true);
    });

    it('secuencia: una capa sin texto alternativo no deja aceptar', async () => {
      await abrir({ tipo: 'secuencia', contenido: secuencia([capa('Papas'), capa('')]) });
      expect(aceptar().disabled).toBe(true);
    });

    it('cinta: abre con dos frases vacías y acepta cuando se escriben', async () => {
      await abrir();
      await elegirTipo('cinta');
      expect(elemento().querySelectorAll('[data-campo="frase"]')).toHaveLength(2);
      expect(aceptar().disabled).toBe(true);
      const [primera, segunda] = Array.from(elemento().querySelectorAll('[data-campo="frase"]')) as HTMLInputElement[];
      for (const [entrada, valor] of [[primera, 'Leña de algarrobo'], [segunda, 'Desde 1998']] as const) {
        entrada.value = valor;
        entrada.dispatchEvent(new Event('input'));
      }
      await estable();
      aceptar().click();
      await estable();
      expect(cerrar).toHaveBeenCalledWith({ tipo: 'cinta', contenido: { frases: ['Leña de algarrobo', 'Desde 1998'] } });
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
      expect(cerrar).toHaveBeenCalledWith({ tipo: 'hero', contenido: expect.objectContaining({ titulo: 'Pollo a la brasa' }), ancla: 'carta' });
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
      expect(aceptar().disabled).toBe(true);
      await escribirAncla('la carta');
      expect(texto('[data-error="ancla"]')).toBe('Use minúsculas, números y guiones, sin espacios ni guion al inicio o al final.');
      await escribirAncla('Carta');
      expect(aceptar().disabled).toBe(true);
    });
  });
});
