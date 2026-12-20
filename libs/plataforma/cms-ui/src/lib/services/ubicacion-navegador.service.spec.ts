import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { UbicacionNavegadorService } from './ubicacion-navegador.service';

type Exito = (posicion: { coords: { latitude: number; longitude: number } }) => void;
type Falla = () => void;

describe('UbicacionNavegadorService (spec 84g)', () => {
  let pedir: ReturnType<typeof vi.fn>;

  const servicio = () => TestBed.inject(UbicacionNavegadorService);

  beforeEach(() => {
    pedir = vi.fn();
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: pedir } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('con permiso devuelve la ubicación, sin alta precisión y con 5 s de espera', async () => {
    pedir.mockImplementation((exito: Exito) => exito({ coords: { latitude: -12.1, longitude: -77.03 } }));

    await expect(servicio().obtener()).resolves.toEqual({ latitud: -12.1, longitud: -77.03 });
    expect(pedir.mock.calls[0][2]).toEqual({ timeout: 5000, enableHighAccuracy: false });
  });

  it('si se niega o falla devuelve null', async () => {
    pedir.mockImplementation((_exito: Exito, falla: Falla) => falla());

    await expect(servicio().obtener()).resolves.toBeNull();
  });

  it('si nadie contesta la pregunta del navegador en 5 s devuelve null', async () => {
    vi.useFakeTimers();
    const ubicacion = servicio().obtener();
    vi.advanceTimersByTime(5000);

    await expect(ubicacion).resolves.toBeNull();
  });

  it('sin geolocalización en el navegador devuelve null', async () => {
    vi.stubGlobal('navigator', {});

    await expect(servicio().obtener()).resolves.toBeNull();
  });
});
