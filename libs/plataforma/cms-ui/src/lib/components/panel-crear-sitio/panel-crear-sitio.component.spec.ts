import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { respuestaSitio } from '../../../testing/sitio-de-prueba';
import type { ProductoConSitio } from '../../models/sitio';
import { ESPERA_DISPONIBILIDAD_MS, PanelCrearSitioComponent, type DatosPanelCrearSitio } from './panel-crear-sitio.component';

const URL_SITIOS = `${API_URL}/cms/sitios`;
const URL_DISPONIBILIDAD = `${URL_SITIOS}/disponibilidad`;
const SAZONPOS: ProductoConSitio = { productoCodigo: 'REST', productoNombre: 'SazónPOS', dominioBase: 'sazonpos.pe' };
const PSICOAGENDA: ProductoConSitio = { productoCodigo: 'PSI', productoNombre: 'PsicoAgenda', dominioBase: 'psicoagenda.pe' };

describe('PanelCrearSitioComponent (spec 83b)', () => {
  let fixture: ComponentFixture<PanelCrearSitioComponent>;
  let http: HttpTestingController;
  let cerrar: ReturnType<typeof vi.fn>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const botonCrear = () => buscar('button[type="submit"]') as HTMLButtonElement;
  const consultasDisponibilidad = () => http.match((pedido) => pedido.url === URL_DISPONIBILIDAD);

  /** Con temporizadores falsos `whenStable` no termina: se vacían las promesas y se pinta a mano. */
  async function pintar(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
  }

  async function abrir(productos: readonly ProductoConSitio[] = [SAZONPOS]): Promise<void> {
    cerrar = vi.fn();
    const datos: DatosPanelCrearSitio = { productos };
    TestBed.configureTestingModule({
      imports: [PanelCrearSitioComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = prepararHttpDePrueba();
    fixture = TestBed.createComponent(PanelCrearSitioComponent);
    await pintar();
  }

  async function escribir(subdominio: string): Promise<void> {
    const campo = buscar('[data-campo="subdominio"]') as HTMLInputElement;
    campo.value = subdominio;
    campo.dispatchEvent(new Event('input'));
    await pintar();
  }

  async function esperarDisponibilidad(): Promise<void> {
    await vi.advanceTimersByTimeAsync(ESPERA_DISPONIBILIDAD_MS);
    await pintar();
  }

  async function responderDisponibilidad(disponible: boolean): Promise<void> {
    const [consulta] = consultasDisponibilidad();
    consulta.flush(disponible ? { disponible: true } : { disponible: false, motivo: 'EN_USO' });
    await pintar();
  }

  beforeEach(() => vi.useFakeTimers());

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('con un solo producto lo muestra fijo y el subdominio lleva su dominio base como sufijo', async () => {
    await abrir();
    expect(texto('[data-producto-fijo]')).toContain('SazónPOS');
    expect(buscar('[data-campo="producto"]')).toBeNull();
    expect(texto('[data-sufijo]')).toBe('.sazonpos.pe');
  });

  it('con varios productos ofrece elegirlo y el sufijo sigue al elegido', async () => {
    await abrir([PSICOAGENDA, SAZONPOS]);
    expect(buscar('[data-campo="producto"]')).not.toBeNull();
    expect(texto('[data-sufijo]')).toBe('.psicoagenda.pe');
  });

  it('TR-CA-289: «donlucho» consulta la disponibilidad 400 ms después de dejar de escribir y muestra «Disponible»', async () => {
    await abrir();
    await escribir('donluc');
    await escribir('donlucho');
    await vi.advanceTimersByTimeAsync(ESPERA_DISPONIBILIDAD_MS - 1);
    expect(http.match((pedido) => pedido.url === URL_DISPONIBILIDAD)).toHaveLength(0);
    expect(botonCrear().disabled).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    const [consulta] = http.match((pedido) => pedido.url === URL_DISPONIBILIDAD);
    expect(consulta.request.params.get('subdominio')).toBe('donlucho');
    consulta.flush({ disponible: true });
    await pintar();

    expect(texto('[data-texto-disponibilidad]')).toBe('Disponible');
    expect(texto('[data-direccion]')).toContain('donlucho.sazonpos.pe');
    expect(botonCrear().disabled).toBe(false);
  });

  it('TR-CA-291: un subdominio de otro tenant muestra «El subdominio no está disponible» y «Crear» queda deshabilitado', async () => {
    await abrir();
    await escribir('donlucho');
    await esperarDisponibilidad();
    await responderDisponibilidad(false);

    expect(texto('[data-texto-disponibilidad]')).toBe('El subdominio no está disponible');
    expect(botonCrear().disabled).toBe(true);
  });

  it.each([
    ['mayúsculas', 'DonLucho'],
    ['2 caracteres', 'dl'],
    ['guion al borde', '-donlucho'],
  ])('con %s muestra el error de formato sin llamar a la API', async (_caso, subdominio) => {
    await abrir();
    await escribir(subdominio);
    await esperarDisponibilidad();

    expect(consultasDisponibilidad()).toHaveLength(0);
    expect(texto('[data-error="subdominio"]')).toContain('De 3 a 40 caracteres');
    expect(buscar('[data-disponibilidad]')).toBeNull();
    expect(botonCrear().disabled).toBe(true);
  });

  it('al crear envía producto y subdominio y cierra el panel con el sitio creado', async () => {
    await abrir();
    await escribir('donlucho');
    await esperarDisponibilidad();
    await responderDisponibilidad(true);

    botonCrear().click();
    await pintar();
    const alta = http.expectOne({ method: 'POST', url: URL_SITIOS });
    expect(alta.request.body).toEqual({ producto_codigo: 'REST', subdominio: 'donlucho' });
    alta.flush(respuestaSitio());
    await vi.runAllTimersAsync();

    expect(cerrar).toHaveBeenCalledWith(expect.objectContaining({ productoCodigo: 'REST', productoNombre: 'SazónPOS', subdominio: 'donlucho' }));
  });

  it('si otro tenant lo toma entre la consulta y el alta, marca el subdominio como no disponible y no cierra', async () => {
    await abrir();
    await escribir('donlucho');
    await esperarDisponibilidad();
    await responderDisponibilidad(true);

    botonCrear().click();
    await pintar();
    http.expectOne(URL_SITIOS).flush({ codigo: 'SUBDOMINIO_NO_DISPONIBLE' }, { status: 409, statusText: 'Conflict' });
    await vi.runAllTimersAsync();
    await pintar();

    expect(texto('[data-texto-disponibilidad]')).toBe('El subdominio no está disponible');
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('otro error del alta se muestra con su mensaje en español', async () => {
    await abrir();
    await escribir('donlucho');
    await esperarDisponibilidad();
    await responderDisponibilidad(true);

    botonCrear().click();
    await pintar();
    http.expectOne(URL_SITIOS).flush({ codigo: 'SITIO_YA_EXISTE' }, { status: 409, statusText: 'Conflict' });
    await vi.runAllTimersAsync();
    await pintar();

    expect(texto('[data-error="panel"]')).toBe('Ya existe un sitio para ese producto.');
  });
});
