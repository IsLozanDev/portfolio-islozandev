import { vi } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CmsMapaDoble, UbicacionNavegadorDoble, usarMapaDoble } from '../../../testing/mapa-doble';
import { UbicacionesClienteDoble } from '../../../testing/ubicaciones-doble';
import { ErrorCms } from '../../models/error-cms';
import type { LugarEncontrado } from '../../models/ubicacion';
import { formularioMapa, type FormularioMapa } from '../../utils/formularios-bloque';
import { CampoUbicacionComponent } from './campo-ubicacion.component';

const COLOR_MARCA = '#a63a12';
const MIRAFLORES = { latitud: -12.1166, longitud: -77.0432 };
const PLAZA_MAYOR = { latitud: -12.0464, longitud: -77.03 };
const NAVEGADOR = { latitud: -12.09, longitud: -77.05 };

describe('CampoUbicacionComponent (specs 84g y 84h)', () => {
  let fixture: ComponentFixture<CampoUbicacionComponent>;
  let grupo: FormularioMapa;
  let navegador: UbicacionNavegadorDoble;
  let busquedas: UbicacionesClienteDoble;

  const mapa = () => fixture.debugElement.query(By.directive(CmsMapaDoble))?.componentInstance as CmsMapaDoble | undefined;

  async function abrir(contenido: Record<string, unknown>, ubicacion: typeof NAVEGADOR | null = null): Promise<void> {
    navegador = new UbicacionNavegadorDoble();
    navegador.ubicacion = ubicacion;
    busquedas = new UbicacionesClienteDoble();
    usarMapaDoble(navegador, busquedas);
    grupo = formularioMapa(contenido);
    fixture = TestBed.createComponent(CampoUbicacionComponent);
    fixture.componentRef.setInput('grupo', grupo);
    fixture.componentRef.setInput('colorMarcador', COLOR_MARCA);
    await fixture.whenStable();
    await fixture.whenStable();
  }

  async function estable(): Promise<void> {
    await fixture.whenStable();
  }

  describe('bloque con coordenadas', () => {
    beforeEach(() => abrir({ direccion: 'Av. La Mar 1234', ...MIRAFLORES, zoom: 16 }));

    it('abre centrado en ellas, con su zoom, el marcador puesto y editable con el color de la marca', () => {
      expect(mapa()?.centro()).toEqual(MIRAFLORES);
      expect(mapa()?.zoom()).toBe(16);
      expect(mapa()?.marcador()).toEqual(MIRAFLORES);
      expect(mapa()?.editable()).toBe(true);
      expect(mapa()?.colorMarcador()).toBe(COLOR_MARCA);
      expect(mapa()?.etiqueta()).toBe('Mapa: elija la ubicación del local');
    });

    it('un clic o un arrastre llenan latitud y longitud con 6 decimales y mueven el marcador, sin recentrar', async () => {
      mapa()?.marcadorCambiado.emit({ latitud: -12.11658349, longitud: -77.04321555 });
      await estable();

      expect(grupo.controls.latitud.value).toBe(-12.116583);
      expect(grupo.controls.longitud.value).toBe(-77.043216);
      expect(grupo.controls.latitud.dirty).toBe(true);
      expect(mapa()?.marcador()).toEqual({ latitud: -12.116583, longitud: -77.043216 });
      expect(mapa()?.centro()).toEqual(MIRAFLORES);
    });

    it('el zoom del mapa llena «Zoom» dentro de 1 a 20', async () => {
      mapa()?.zoomCambiado.emit(15);
      await estable();
      expect(grupo.controls.zoom.value).toBe(15);

      mapa()?.zoomCambiado.emit(22);
      await estable();
      expect(grupo.controls.zoom.value).toBe(20);
    });

    it('escribir una latitud válida mueve el marcador y centra el mapa', async () => {
      grupo.controls.latitud.setValue(-12.05);
      await estable();

      expect(mapa()?.marcador()).toEqual({ latitud: -12.05, longitud: MIRAFLORES.longitud });
      expect(mapa()?.centro()).toEqual({ latitud: -12.05, longitud: MIRAFLORES.longitud });
    });

    it('un valor inválido deja el marcador donde estaba', async () => {
      grupo.controls.latitud.setValue(-95);
      await estable();

      expect(mapa()?.marcador()).toEqual(MIRAFLORES);
    });

    it('escribir el zoom lo lleva al mapa', async () => {
      grupo.controls.zoom.setValue(12);
      await estable();

      expect(mapa()?.zoom()).toBe(12);
    });
  });

  describe('bloque nuevo, sin coordenadas', () => {
    const NUEVO = { direccion: '', latitud: null, longitud: null, zoom: 16 };

    it('con permiso, centra en la ubicación del navegador con zoom 16, sin marcador y con latitud y longitud vacías', async () => {
      await abrir(NUEVO, NAVEGADOR);

      expect(mapa()?.centro()).toEqual(NAVEGADOR);
      expect(mapa()?.zoom()).toBe(16);
      expect(mapa()?.marcador()).toBeNull();
      expect(grupo.controls.latitud.value).toBeNull();
      expect(grupo.controls.longitud.value).toBeNull();
    });

    it('sin permiso o sin respuesta, centra en la Plaza Mayor de Lima con zoom 12, sin marcador', async () => {
      await abrir(NUEVO, null);

      expect(mapa()?.centro()).toEqual(PLAZA_MAYOR);
      expect(mapa()?.zoom()).toBe(12);
      expect(mapa()?.marcador()).toBeNull();
    });

    it('el primer clic pone el marcador y llena las coordenadas', async () => {
      await abrir(NUEVO, null);
      mapa()?.marcadorCambiado.emit(MIRAFLORES);
      await estable();

      expect(mapa()?.marcador()).toEqual(MIRAFLORES);
      expect(grupo.controls.latitud.valid && grupo.controls.longitud.valid).toBe(true);
    });
  });

  describe('«Ubicar en el mapa» (84h)', () => {
    const LA_MAR: LugarEncontrado = { nombre: '1234, Avenida La Mar, Miraflores, Lima, Perú', latitud: -12.116583, longitud: -77.043215 };
    const LARCO: LugarEncontrado = { nombre: '345, Avenida José Larco, Miraflores, Lima, Perú', latitud: -12.121, longitud: -77.0297 };
    const TRUJILLO: LugarEncontrado = { nombre: 'Avenida Larco, Trujillo, La Libertad, Perú', latitud: -8.1239, longitud: -79.0395 };
    const NUEVO = { direccion: 'Av. La Mar 1234, Miraflores', latitud: null, longitud: null, zoom: 12 };

    const elemento = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
    const boton = () => elemento('[data-accion="ubicar"]') as HTMLButtonElement;
    const aviso = () => elemento('[data-aviso-busqueda]')?.textContent?.trim() ?? '';
    const opciones = () => [...fixture.nativeElement.querySelectorAll('[data-lugar]')] as HTMLButtonElement[];

    async function ubicar(respuesta: () => Promise<LugarEncontrado[]>): Promise<void> {
      busquedas.respuesta = respuesta;
      boton().click();
      await estable();
    }

    it('con menos de 5 caracteres en la dirección el botón está deshabilitado', async () => {
      await abrir({ ...NUEVO, direccion: 'Av. ' });
      expect(boton().disabled).toBe(true);

      grupo.controls.direccion.setValue('Av. La');
      await estable();
      expect(boton().disabled).toBe(false);
      expect(boton().textContent).toContain('Ubicar en el mapa');
    });

    it('un solo resultado lleva el marcador ahí, centra con zoom 16 y llena latitud, longitud y zoom', async () => {
      await abrir(NUEVO);
      await ubicar(async () => [LA_MAR]);

      const coordenadas = { latitud: LA_MAR.latitud, longitud: LA_MAR.longitud };
      expect(busquedas.direcciones).toEqual(['Av. La Mar 1234, Miraflores']);
      expect(mapa()?.marcador()).toEqual(coordenadas);
      expect(mapa()?.centro()).toEqual(coordenadas);
      expect(mapa()?.zoom()).toBe(16);
      expect([grupo.controls.latitud.value, grupo.controls.longitud.value, grupo.controls.zoom.value]).toEqual([LA_MAR.latitud, LA_MAR.longitud, 16]);
      expect(grupo.controls.latitud.dirty).toBe(true);
      expect(opciones()).toEqual([]);
    });

    it('mientras busca, el botón dice «Buscando…» y está deshabilitado', async () => {
      await abrir(NUEVO);
      let responder: (lugares: LugarEncontrado[]) => void = () => undefined;
      busquedas.respuesta = () => new Promise((resolver) => (responder = resolver));
      boton().click();
      await estable();

      expect(boton().disabled).toBe(true);
      expect(boton().getAttribute('aria-busy')).toBe('true');
      expect(boton().textContent).toContain('Buscando…');

      responder([LA_MAR]);
      await estable();
      await estable();
      expect(boton().disabled).toBe(false);
    });

    it('con varios resultados muestra la lista; elegir uno lleva el marcador ahí y la cierra', async () => {
      await abrir({ ...NUEVO, direccion: 'Av. Larco 345' });
      await ubicar(async () => [LARCO, TRUJILLO, LA_MAR]);

      expect(opciones().map((opcion) => opcion.textContent?.trim())).toEqual([LARCO, TRUJILLO, LA_MAR].map((lugar) => `location_on${lugar.nombre}`));
      expect(aviso()).toBe('3 lugares coinciden. Elija el del local:');
      expect(mapa()?.marcador()).toBeNull();

      opciones()[1].click();
      await estable();
      expect(mapa()?.marcador()).toEqual({ latitud: TRUJILLO.latitud, longitud: TRUJILLO.longitud });
      expect(opciones()).toEqual([]);
      expect(aviso()).toBe('');
    });

    it('las opciones son botones (Tab y Enter) y Escape cierra la lista sin llegar al panel', async () => {
      await abrir(NUEVO);
      await ubicar(async () => [LARCO, TRUJILLO]);
      expect(opciones().every((opcion) => opcion.tagName === 'BUTTON' && opcion.type === 'button')).toBe(true);

      const escapeQueLlegaAfuera = vi.fn();
      fixture.nativeElement.addEventListener('keydown', escapeQueLlegaAfuera);
      opciones()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await estable();
      expect(opciones()).toEqual([]);
      expect(escapeQueLlegaAfuera).not.toHaveBeenCalled();
    });

    it('editar la dirección cierra la lista', async () => {
      await abrir(NUEVO);
      await ubicar(async () => [LARCO, TRUJILLO]);

      grupo.controls.direccion.setValue('Av. Larco 345, Miraflores');
      await estable();
      expect(opciones()).toEqual([]);
    });

    it('sin resultados avisa y el marcador no se mueve', async () => {
      await abrir({ direccion: 'Calle Los Pinos s/n', ...MIRAFLORES, zoom: 16 });
      await ubicar(async () => []);

      expect(aviso()).toContain('No encontramos esa dirección. Pruebe con la calle y el distrito, o marque el local en el mapa.');
      expect(mapa()?.marcador()).toEqual(MIRAFLORES);
      expect(grupo.controls.latitud.value).toBe(MIRAFLORES.latitud);
    });

    it.each([
      [429, 'BUSQUEDA_LIMITADA', 'Hay muchas búsquedas en este momento. Intente de nuevo en unos segundos.'],
      [503, 'GEOCODIFICACION_NO_DISPONIBLE', 'La búsqueda no está disponible ahora. Marque el local en el mapa.'],
      [null, 'DESCONOCIDO', 'La búsqueda no está disponible ahora. Marque el local en el mapa.'],
    ])('un error %s avisa y el selector del mapa sigue funcionando', async (estado, codigo, texto) => {
      await abrir(NUEVO);
      await ubicar(async () => Promise.reject(new ErrorCms(codigo, estado)));
      expect(aviso()).toContain(texto);

      mapa()?.marcadorCambiado.emit(MIRAFLORES);
      await estable();
      expect(mapa()?.marcador()).toEqual(MIRAFLORES);
    });

    it('el aviso se borra al editar la dirección y en la siguiente búsqueda', async () => {
      await abrir(NUEVO);
      await ubicar(async () => []);
      grupo.controls.direccion.setValue('Av. La Mar 1234, Miraflores, Lima');
      await estable();
      expect(aviso()).toBe('');

      await ubicar(async () => []);
      expect(aviso()).not.toBe('');
      await ubicar(async () => [LA_MAR]);
      expect(aviso()).toBe('');
    });

    it('con el marcador ya puesto, la búsqueda lo mueve sin preguntar', async () => {
      await abrir({ direccion: 'Av. La Mar 1234, Miraflores', latitud: -12.05, longitud: -77.03, zoom: 14 });
      await ubicar(async () => [LA_MAR]);

      expect(mapa()?.marcador()).toEqual({ latitud: LA_MAR.latitud, longitud: LA_MAR.longitud });
      expect(grupo.controls.zoom.value).toBe(16);
    });
  });
});
