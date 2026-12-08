import type { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import type { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatRadioGroupHarness } from '@angular/material/radio/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideRouter } from '@angular/router';
import { SesionService } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { cuerpoErrorBlob, EMPRESAS_REGISTRO, SIN_EMPRESAS_REGISTRO, UNA_EMPRESA_REGISTRO } from '../../../testing/registro-ventas-de-prueba';
import type { EmpresaConEmisorRespuesta } from '../../models/emisor';
import { PERMISOS_FE_UI } from '../../models/permisos-fe';
import { CIERRE_POR_MFA, PanelRegistroVentasComponent, type DatosPanelRegistroVentas } from './panel-registro-ventas.component';

const URL_EMISORES = `${API_URL}/fe/emisores`;
const URL_REGISTRO = `${API_URL}/fe/registro-ventas`;
const SIETE_DE_DICIEMBRE = new Date('2026-12-07T15:00:00.000Z');
const NOMBRE_XLSX = 'registro-ventas-20611122233-2026-11.xlsx';

@Component({ selector: 'vit-destino-registro', template: '' })
class Destino {}

interface OpcionesApertura {
  empresas?: EmpresaConEmisorRespuesta[];
  hoy?: Date;
  permisos?: string[];
}

describe('PanelRegistroVentasComponent (spec 119b)', () => {
  let fixture: ComponentFixture<PanelRegistroVentasComponent>;
  let cargador: HarnessLoader;
  let http: HttpTestingController;
  let cerrar: ReturnType<typeof vi.fn>;
  let toast: ReturnType<typeof vi.fn>;
  let clicDescarga: ReturnType<typeof vi.spyOn>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const botonDescargar = () => buscar('button[type="submit"]') as HTMLButtonElement | null;
  const select = (campo: string) => cargador.getHarness(MatSelectHarness.with({ selector: `[data-campo="${campo}"]` }));
  const esperarRegistro = (): TestRequest => http.expectOne((solicitud) => solicitud.url === URL_REGISTRO);

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await fixture.whenStable();
  }

  function montar({ hoy = SIETE_DE_DICIEMBRE, permisos = [PERMISOS_FE_UI.configurar] }: OpcionesApertura = {}): void {
    cerrar = vi.fn();
    toast = vi.fn();
    const datos: DatosPanelRegistroVentas = { hoy, urlEmisores: '/admin/fe/emisores' };
    TestBed.configureTestingModule({ imports: [PanelRegistroVentasComponent] });
    http = prepararHttpDePrueba([
      provideRouter([{ path: '**', component: Destino }]),
      { provide: MAT_DIALOG_DATA, useValue: datos },
      { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      { provide: SesionService, useValue: new DobleSesion().conPermisos(...permisos) },
      { provide: AvisosService, useValue: { toast } },
    ]);
    fixture = TestBed.createComponent(PanelRegistroVentasComponent);
    cargador = TestbedHarnessEnvironment.loader(fixture);
  }

  async function abrir(opciones: OpcionesApertura = {}): Promise<void> {
    montar(opciones);
    http.expectOne(URL_EMISORES).flush(opciones.empresas ?? EMPRESAS_REGISTRO);
    await estable();
  }

  async function descargar(): Promise<TestRequest> {
    botonDescargar()?.click();
    await estable();
    return esperarRegistro();
  }

  /** El cuerpo del error llega como Blob y se lee aparte: hace falta una vuelta más. */
  async function responderError(codigo: string, status: number, statusText: string): Promise<void> {
    (await descargar()).flush(cuerpoErrorBlob(codigo), { status, statusText });
    await estable();
    await estable();
  }

  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    clicDescarga = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  it('con varias empresas: solo las que tienen emisor, la primera elegida, noviembre de 2026 y Excel', async () => {
    await abrir();
    const empresa = await select('empresa');
    await empresa.open();

    expect(await Promise.all((await empresa.getOptions()).map((opcion) => opcion.getText()))).toEqual([
      'Sazón Andina SAC · RUC 20611122233',
      'Sazón Andina Sur SAC · RUC 20622233344',
      'Catering Miraflores EIRL · RUC 20633344455',
    ]);
    expect(await empresa.getValueText()).toBe('Sazón Andina SAC · RUC 20611122233');
    expect(await (await select('mes')).getValueText()).toBe('Noviembre');
    expect(await (await select('anio')).getValueText()).toBe('2026');
    expect(await (await cargador.getHarness(MatRadioGroupHarness)).getCheckedValue()).toBe('XLSX');
    expect(texto('[data-ayuda="periodo"]')).toBe('Del 1 al 30 de noviembre de 2026, por fecha de emisión.');
    expect(texto('[data-nota]')).toContain('Los comprobantes pendientes de respuesta de SUNAT no se incluyen.');
    expect(texto('[data-resumen]')).toBe('Sazón Andina SAC · Noviembre 2026 · Excel');
  });

  it('con una sola empresa con emisor, viene elegida y es de solo lectura', async () => {
    await abrir({ empresas: UNA_EMPRESA_REGISTRO });

    const fija = buscar('[data-campo="empresa-fija"]') as HTMLInputElement;
    expect(fija.readOnly).toBe(true);
    expect(fija.value).toBe('Sazón Andina SAC · RUC 20611122233');
    expect(buscar('[data-campo="empresa"]')).toBeNull();
    expect(botonDescargar()?.disabled).toBe(false);
  });

  it('sin empresas con emisor: estado vacío, enlace a Emisor electrónico con plat.fe.configurar y sin «Descargar»', async () => {
    await abrir({ empresas: SIN_EMPRESAS_REGISTRO });

    expect(texto('[data-vacio="empresas"]')).toContain('No hay empresas con emisor configurado');
    expect(buscar('[data-accion="ir-emisores"]')?.getAttribute('href')).toBe('/admin/fe/emisores');
    expect(botonDescargar()).toBeNull();
    (buscar('[data-accion="cerrar"]') as HTMLButtonElement).click();
    expect(cerrar).toHaveBeenCalledWith();
  });

  it('seguir el enlace a Emisor electrónico cierra el panel', async () => {
    await abrir({ empresas: SIN_EMPRESAS_REGISTRO });

    // `click()` de los enlaces está simulado para las descargas: se dispara el evento.
    buscar('[data-accion="ir-emisores"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    await estable();

    expect(cerrar).toHaveBeenCalledOnce();
  });

  it('sin plat.fe.configurar, el estado vacío no trae el enlace', async () => {
    await abrir({ empresas: SIN_EMPRESAS_REGISTRO, permisos: [] });

    expect(buscar('[data-vacio="empresas"]')).not.toBeNull();
    expect(buscar('[data-accion="ir-emisores"]')).toBeNull();
  });

  it('los meses futuros salen deshabilitados; al volver al año en curso un mes futuro baja al mes en curso', async () => {
    await abrir({ hoy: new Date('2026-10-15T15:00:00.000Z') });
    const mes = await select('mes');
    await mes.open();
    const deshabilitados = [];
    for (const opcion of await mes.getOptions()) {
      if (await opcion.isDisabled()) deshabilitados.push(await opcion.getText());
    }
    expect(deshabilitados).toEqual(['Noviembre', 'Diciembre']);
    await mes.close();

    await (await select('anio')).clickOptions({ text: '2025' });
    await (await select('mes')).clickOptions({ text: 'Diciembre' });
    await (await select('anio')).clickOptions({ text: '2026' });
    await estable();

    expect(await (await select('mes')).getValueText()).toBe('Octubre');
  });

  it('«Descargar» en XLSX baja el archivo con el nombre de la API, deja el panel abierto y avisa', async () => {
    await abrir();

    const peticion = await descargar();
    expect(peticion.request.params.toString()).toBe('empresa_id=e-andina&periodo=2026-11&formato=XLSX');
    peticion.flush(new Blob(['x']), { headers: { 'Content-Disposition': `attachment; filename="${NOMBRE_XLSX}"` } });
    await estable();

    expect(clicDescarga).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledWith('exito', 'Registro descargado · noviembre de 2026 · Excel');
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('«Descargar» en TXT pide SIRE_TXT y el aviso dice TXT', async () => {
    await abrir();
    await (await cargador.getHarness(MatRadioGroupHarness)).checkRadioButton({ selector: '[data-formato="SIRE_TXT"]' });
    await estable();
    expect(texto('[data-resumen]')).toBe('Sazón Andina SAC · Noviembre 2026 · TXT');

    const peticion = await descargar();
    expect(peticion.request.params.get('formato')).toBe('SIRE_TXT');
    peticion.flush(new Blob(['x']));
    await estable();

    expect(toast).toHaveBeenCalledWith('exito', 'Registro descargado · noviembre de 2026 · TXT');
  });

  it('mientras descarga, el botón dice «Descargando…» y queda deshabilitado', async () => {
    await abrir();

    const peticion = await descargar();
    expect(botonDescargar()?.disabled).toBe(true);
    expect(botonDescargar()?.textContent?.trim()).toBe('Descargando…');
    peticion.flush(new Blob(['x']));
    await estable();
    expect(botonDescargar()?.textContent?.trim()).toBe('Descargar');
  });

  it('con más de 10 000 comprobantes muestra el mensaje y no se cierra; cambiar el periodo lo quita', async () => {
    await abrir();

    await responderError('EXPORTACION_DEMASIADO_GRANDE', 422, 'Unprocessable Entity');

    expect(texto('[data-error="descarga"]')).toContain('El periodo tiene más de 10 000 comprobantes y no se puede descargar desde aquí.');
    expect(cerrar).not.toHaveBeenCalled();

    await (await select('mes')).clickOptions({ text: 'Octubre' });
    await estable();
    expect(buscar('[data-error="descarga"]')).toBeNull();
  });

  it('un 503 de auditoría muestra su mensaje en el panel', async () => {
    await abrir();

    await responderError('AUDITORIA_NO_DISPONIBLE', 503, 'Service Unavailable');

    expect(texto('[data-error="descarga"]')).toContain('No se pudo registrar la descarga en la auditoría. Intente en unos minutos.');
  });

  it('si el MFA venció, se cierra avisando a la página para que repita el paso por MFA', async () => {
    await abrir();

    await responderError('MFA_REQUERIDA', 401, 'Unauthorized');

    expect(cerrar).toHaveBeenCalledWith(CIERRE_POR_MFA);
    expect(buscar('[data-error="descarga"]')).toBeNull();
  });

  it('si no se pudo leer la lista de empresas, lo dice en el panel', async () => {
    montar({ permisos: [] });
    http.expectOne(URL_EMISORES).flush({ codigo: 'SIN_PERMISO', mensaje: 'x' }, { status: 403, statusText: 'Forbidden' });
    await estable();

    expect(texto('[data-error="empresas"]')).toContain('No se pudo leer la lista de empresas.');
    expect(buscar('[data-vacio="empresas"]')).toBeNull();
    expect(botonDescargar()).toBeNull();
  });
});
