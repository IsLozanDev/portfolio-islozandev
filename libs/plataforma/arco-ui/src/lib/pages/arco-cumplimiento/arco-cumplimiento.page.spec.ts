import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { cumplimientoDePrueba, MESES_CON_SOLICITUDES } from '../../../testing/cumplimiento-de-prueba';
import { DobleArcoCliente } from '../../../testing/doble-arco';
import { aCumplimientoArco } from '../../models/cumplimiento-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { ArcoCumplimientoPage } from './arco-cumplimiento.page';

const RUTA_CUMPLIMIENTO = '/admin/arco/cumplimiento';
/** 26 de diciembre de 2026 a las 10:00 de Lima. */
const AHORA = new Date('2026-12-26T15:00:00Z');

describe('ArcoCumplimientoPage (spec 67b)', () => {
  let harness: RouterTestingHarness;
  let cliente: DobleArcoCliente;

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const textos = (selector: string) => [...elemento().querySelectorAll(selector)].map((nodo) => nodo.textContent?.trim());
  /** El valor de cada celda de la columna, sin la etiqueta que solo se ve en celular. */
  const valores = (columna: string) =>
    [...elemento().querySelectorAll(`td.mat-column-${columna}`)].map((celda) => {
      const copia = celda.cloneNode(true) as HTMLElement;
      copia.querySelectorAll('[data-etiqueta-movil]').forEach((etiqueta) => etiqueta.remove());
      return copia.textContent?.trim();
    });
  const boton = (accion: string) => elemento().querySelector(`[data-accion="${accion}"]`) as HTMLButtonElement;

  async function estable(): Promise<void> {
    await Promise.resolve();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
  }

  async function abrir(ruta = RUTA_CUMPLIMIENTO): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'admin/arco/cumplimiento', component: ArcoCumplimientoPage }]), { provide: ArcoCliente, useValue: cliente }],
    });
    harness = await RouterTestingHarness.create(ruta);
    await estable();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(AHORA);
    cliente = new DobleArcoCliente();
    cliente.cumplimiento.mockResolvedValue(aCumplimientoArco(cumplimientoDePrueba(MESES_CON_SOLICITUDES)));
  });

  afterEach(() => vi.useRealTimers());

  it('sin año en la URL pide el actual y muestra los doce meses más el total', async () => {
    await abrir();

    expect(cliente.cumplimiento).toHaveBeenCalledWith(2026);
    expect(textos('[data-anio]')).toEqual(['2026']);
    const meses = valores('mes');
    expect(meses).toHaveLength(13);
    expect(meses.slice(0, 2)).toEqual(['Enero', 'Febrero']);
    expect(meses.at(-1)).toBe('Total del año');
    expect(valores('porcentajeEnPlazo')).toEqual([...Array(9).fill('—'), '50 %', '—', '66.67 %', '60 %']);
  });

  it('la fila de total suma cada columna y un fuera de plazo mayor que cero va en color de error', async () => {
    await abrir();

    const ultima = (columna: string) => valores(columna).at(-1);
    expect([ultima('total'), ultima('enPlazo'), ultima('fueraDePlazo'), ultima('enCurso')]).toEqual(['6', '3', '2', '1']);
    expect(elemento().querySelectorAll('[data-fuera-de-plazo].text-error')).toHaveLength(3);
  });

  it('«Año siguiente» se deshabilita en el año actual; «Año anterior» cambia la URL y vuelve a pedir', async () => {
    await abrir();
    expect(boton('anio-siguiente').disabled).toBe(true);
    expect(boton('anio-anterior').disabled).toBe(false);

    boton('anio-anterior').click();
    await estable();

    expect(TestBed.inject(Router).url).toBe(`${RUTA_CUMPLIMIENTO}?anio=2025`);
    expect(cliente.cumplimiento).toHaveBeenLastCalledWith(2025);
    expect(boton('anio-siguiente').disabled).toBe(false);
  });

  it('en 2000 «Año anterior» está deshabilitado', async () => {
    await abrir(`${RUTA_CUMPLIMIENTO}?anio=2000`);
    expect(cliente.cumplimiento).toHaveBeenCalledWith(2000);
    expect(boton('anio-anterior').disabled).toBe(true);
  });

  it('un año inválido en la URL muestra el actual', async () => {
    await abrir(`${RUTA_CUMPLIMIENTO}?anio=1999`);
    expect(cliente.cumplimiento).toHaveBeenCalledWith(2026);
    expect(textos('[data-anio]')).toEqual(['2026']);
  });

  it('un año sin solicitudes muestra el estado vacío con el selector visible', async () => {
    cliente.cumplimiento.mockResolvedValue(aCumplimientoArco(cumplimientoDePrueba([], 2024)));
    await abrir(`${RUTA_CUMPLIMIENTO}?anio=2024`);

    expect(elemento().textContent).toContain('Sin solicitudes recibidas en 2024');
    expect(elemento().querySelector('vit-tabla')).toBeNull();
    expect(elemento().querySelector('[data-selector="anio"]')).not.toBeNull();
  });

  it('si la API falla no muestra la tabla ni el vacío: el aviso es del shell', async () => {
    cliente.cumplimiento.mockRejectedValue(new Error('caída'));
    await abrir();

    expect(elemento().querySelector('vit-tabla')).toBeNull();
    expect(elemento().textContent).not.toContain('Sin solicitudes');
  });
});
