import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MotorMapaDoble, proveerMotorMapaDoble, type MapaDoble } from '../../../testing/motor-mapa.doble';
import { CONFIG_MAPA, CONFIG_MAPA_POR_DEFECTO } from '../../config/mapa.config';
import type { CoordenadasMapa } from '../../models/mapa';
import { CmsMapaComponent } from './mapa.component';

const MIRAFLORES: CoordenadasMapa = { latitud: -12.1166, longitud: -77.0432 };
const OTRO_PUNTO: CoordenadasMapa = { latitud: -12.05, longitud: -77.04 };
const COLOR_MARCA = '#A63A12';
const ETIQUETA = 'Mapa: Av. La Mar 1234, Miraflores';

describe('CmsMapaComponent (spec 84g)', () => {
  let fixture: ComponentFixture<CmsMapaComponent>;
  let motor: MotorMapaDoble;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const mapa = () => motor.mapa as MapaDoble;

  async function mostrar(entradas: Record<string, unknown> = {}): Promise<void> {
    fixture = TestBed.createComponent(CmsMapaComponent);
    const valores = { centro: MIRAFLORES, zoom: 16, marcador: MIRAFLORES, colorMarcador: COLOR_MARCA, etiqueta: ETIQUETA, ...entradas };
    for (const [nombre, valor] of Object.entries(valores)) fixture.componentRef.setInput(nombre, valor);
    await fixture.whenStable();
    await fixture.whenStable();
  }

  async function cambiar(nombre: string, valor: unknown): Promise<void> {
    fixture.componentRef.setInput(nombre, valor);
    await fixture.whenStable();
  }

  beforeEach(() => {
    motor = new MotorMapaDoble();
    TestBed.configureTestingModule({ providers: [proveerMotorMapaDoble(motor)] });
  });

  it('pinta el mapa centrado, con su zoom, el estilo de la configuración y el marcador del color de la marca', async () => {
    await mostrar();

    expect(motor.opciones).toMatchObject({ centro: MIRAFLORES, zoom: 16, urlEstilo: CONFIG_MAPA_POR_DEFECTO.urlEstilo, interactivo: true });
    expect(mapa().marcador).toEqual({ coordenadas: MIRAFLORES, color: COLOR_MARCA, editable: false });
  });

  it('el contenedor es una región con la etiqueta del mapa', async () => {
    await mostrar();
    const region = elemento().querySelector('[role="region"]');

    expect(region?.getAttribute('aria-label')).toBe(ETIQUETA);
    expect(motor.opciones?.contenedor).toBe(region);
  });

  it('toma la URL del estilo de CONFIG_MAPA', async () => {
    const urlPropia = 'https://teselas.ejemplo.pe/estilo.json';
    TestBed.overrideProvider(CONFIG_MAPA, { useValue: { ...CONFIG_MAPA_POR_DEFECTO, urlEstilo: urlPropia } });
    await mostrar();

    expect(motor.opciones?.urlEstilo).toBe(urlPropia);
  });

  it('sin marcador no pone ninguno', async () => {
    await mostrar({ marcador: null });

    expect(mapa().marcador).toBeNull();
  });

  it('sin interacción, el mapa no se arrastra y no escucha eventos', async () => {
    await mostrar({ interactivo: false });

    expect(motor.opciones?.interactivo).toBe(false);
    expect(motor.opciones?.eventos).toBeUndefined();
  });

  it('interactivo pero no editable: se mueve, sin eventos de edición', async () => {
    await mostrar();

    expect(motor.opciones?.eventos).toBeUndefined();
  });

  describe('editable', () => {
    const emitidos = { marcador: [] as CoordenadasMapa[], zoom: [] as number[] };

    beforeEach(async () => {
      emitidos.marcador = [];
      emitidos.zoom = [];
      await mostrar({ editable: true });
      fixture.componentInstance.marcadorCambiado.subscribe((coordenadas) => emitidos.marcador.push(coordenadas));
      fixture.componentInstance.zoomCambiado.subscribe((zoom) => emitidos.zoom.push(zoom));
    });

    it('el marcador se puede arrastrar', () => {
      expect(mapa().marcador?.editable).toBe(true);
    });

    it('un clic emite sus coordenadas', () => {
      mapa().hacerClic(OTRO_PUNTO);

      expect(emitidos.marcador).toEqual([OTRO_PUNTO]);
    });

    it('soltar el marcador, también con el teclado, emite sus coordenadas', () => {
      mapa().soltarMarcador(OTRO_PUNTO);

      expect(emitidos.marcador).toEqual([OTRO_PUNTO]);
    });

    it('el zoom se emite redondeado a entero', () => {
      mapa().cambiarZoom(14.6);

      expect(emitidos.zoom).toEqual([15]);
    });

    it('no emite si el entero no cambia', () => {
      mapa().cambiarZoom(16.3);

      expect(emitidos.zoom).toEqual([]);
    });
  });

  it('al cambiar el centro, el zoom o el marcador, el mapa los sigue', async () => {
    await mostrar();
    await cambiar('centro', OTRO_PUNTO);
    await cambiar('zoom', 12);
    await cambiar('marcador', OTRO_PUNTO);

    expect(mapa().centro).toEqual(OTRO_PUNTO);
    expect(mapa().zoom).toBe(12);
    expect(mapa().marcador?.coordenadas).toEqual(OTRO_PUNTO);
  });

  it('si el motor falla, el mapa se oculta', async () => {
    motor.falla = true;
    await mostrar();

    expect(elemento().hidden).toBe(true);
  });

  it('se destruye con el componente', async () => {
    await mostrar();
    fixture.destroy();

    expect(mapa().destruido).toBe(true);
  });
});
