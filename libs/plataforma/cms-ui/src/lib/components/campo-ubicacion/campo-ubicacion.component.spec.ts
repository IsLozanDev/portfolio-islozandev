import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CmsMapaDoble, UbicacionNavegadorDoble, usarMapaDoble } from '../../../testing/mapa-doble';
import { formularioMapa, type FormularioMapa } from '../../utils/formularios-bloque';
import { CampoUbicacionComponent } from './campo-ubicacion.component';

const COLOR_MARCA = '#a63a12';
const MIRAFLORES = { latitud: -12.1166, longitud: -77.0432 };
const PLAZA_MAYOR = { latitud: -12.0464, longitud: -77.03 };
const NAVEGADOR = { latitud: -12.09, longitud: -77.05 };

describe('CampoUbicacionComponent (spec 84g)', () => {
  let fixture: ComponentFixture<CampoUbicacionComponent>;
  let grupo: FormularioMapa;
  let navegador: UbicacionNavegadorDoble;

  const mapa = () => fixture.debugElement.query(By.directive(CmsMapaDoble))?.componentInstance as CmsMapaDoble | undefined;

  async function abrir(contenido: Record<string, unknown>, ubicacion: typeof NAVEGADOR | null = null): Promise<void> {
    navegador = new UbicacionNavegadorDoble();
    navegador.ubicacion = ubicacion;
    usarMapaDoble(navegador);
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
});
