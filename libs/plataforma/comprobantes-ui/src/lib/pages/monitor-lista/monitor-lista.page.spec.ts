import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { respuestaDetalleDePrueba, SUCURSAL_ID } from '../../../testing/comprobante-de-prueba';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL } from '../../../testing/http-de-prueba';
import type { ComprobanteMonitorRespuesta } from '../../models/comprobante-monitor';
import { CIERRE_POR_MFA, PanelRegistroVentasComponent, type ResultadoPanelRegistroVentas } from '../../components/panel-registro-ventas/panel-registro-ventas.component';
import { MENSAJES_MONITOR } from '../../models/mensajes-monitor';
import { PERMISOS_FE_UI } from '../../models/permisos-fe';
import { MonitorListaPage } from './monitor-lista.page';

const URL_MONITOR = `${API_URL}/fe/monitor/comprobantes`;
const URL_TOTALES = `${URL_MONITOR}/totales`;
const URL_EXPORTACION = `${URL_MONITOR}/exportacion`;
const RUTA_MFA = '/auth/mfa';
const SUCURSAL_SUR = 's-sur';
const SUCURSALES = [
  { id: SUCURSAL_ID, empresaId: 'e-1', codigo: 'MIR', nombre: 'Miraflores' },
  { id: SUCURSAL_SUR, empresaId: 'e-1', codigo: 'SUR', nombre: 'Surco' },
];
const SEMANA = '/admin/fe/monitor?fecha_desde=2026-12-01&fecha_hasta=2026-12-07';
const TOTALES = { ACEPTADO: 120, RECHAZADO: 3, PENDIENTE_ENVIO: 1 };

const rechazado = (indice: number): ComprobanteMonitorRespuesta => ({
  ...respuestaDetalleDePrueba({
    id: `c-${indice}`,
    numero: `F001-0000012${indice}`,
    estado: 'RECHAZADO',
    codigo_respuesta: '2800',
    descripcion_respuesta: 'El dato ingresado en el tipo de documento no está permitido',
  }),
});

interface OpcionesApertura {
  permisos?: string[];
  mfaVigente?: boolean;
}

@Component({ selector: 'vit-destino-monitor', template: '' })
class Destino {}

describe('MonitorListaPage (spec 58)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let avisos: { error: ReturnType<typeof vi.fn>; advertencia: ReturnType<typeof vi.fn> };
  let cierrePanel: Subject<ResultadoPanelRegistroVentas | undefined>;
  let panel: { abrir: ReturnType<typeof vi.fn> };

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const url = () => decodeURIComponent(TestBed.inject(Router).url);
  const filas = () => [...elemento().querySelectorAll('tr[mat-row]')].map((fila) => fila.textContent?.replace(/\s+/g, ' ').trim() ?? '');
  const contador = (estado: string) => elemento().querySelector(`[data-estado="${estado}"]`) as HTMLButtonElement;
  const esperarLista = (): TestRequest => http.expectOne((solicitud) => solicitud.url === URL_MONITOR);
  const esperarTotales = (): TestRequest => http.expectOne((solicitud) => solicitud.url === URL_TOTALES);

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await harness.fixture.whenStable();
  }

  async function abrir(ruta: string, opciones: OpcionesApertura = {}): Promise<void> {
    const sesion = new DobleSesion();
    sesion.contexto.set({
      permisos: opciones.permisos ?? [PERMISOS_FE_UI.monitorear, PERMISOS_FE_UI.exportar],
      mfaVigente: opciones.mfaVigente ?? false,
      sucursales: SUCURSALES,
      sucursalActual: SUCURSAL_ID,
    });
    avisos = { error: vi.fn(async () => undefined), advertencia: vi.fn(async () => undefined) };
    cierrePanel = new Subject();
    panel = { abrir: vi.fn(() => ({ afterClosed: () => cierrePanel })) };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'admin/fe/monitor', component: MonitorListaPage },
          { path: '**', component: Destino },
        ]),
        { provide: SesionService, useValue: sesion },
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL, rutas: { mfa: RUTA_MFA } } },
        { provide: AvisosService, useValue: avisos },
        { provide: PanelLateralService, useValue: panel },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create(ruta);
    await estable();
  }

  async function responder(lista: object, totales: object | null = TOTALES): Promise<void> {
    esperarLista().flush(lista);
    if (totales) esperarTotales().flush(totales);
    await estable();
  }

  afterEach(() => http.verify());

  it('sin parámetros: la URL toma los últimos 7 días, sin estado, y pide lista y totales con ese rango', async () => {
    await abrir('/admin/fe/monitor');
    const lista = esperarLista();
    const parametros = lista.request.params;
    const desde = new Date(`${parametros.get('fecha_desde')}T00:00:00Z`).getTime();
    const hasta = new Date(`${parametros.get('fecha_hasta')}T00:00:00Z`).getTime();

    expect((hasta - desde) / 86_400_000).toBe(6);
    expect(url()).toBe(`/admin/fe/monitor?fecha_desde=${parametros.get('fecha_desde')}&fecha_hasta=${parametros.get('fecha_hasta')}`);
    expect(parametros.keys().sort()).toEqual(['fecha_desde', 'fecha_hasta', 'pagina', 'tamano']);
    expect(parametros.get('tamano')).toBe('50');
    lista.flush({ items: [], total: 0 });
    esperarTotales().flush({});
    await estable();
    expect(elemento().textContent).toContain(MENSAJES_MONITOR.sinResultados);
  });

  it('TR-CA-159: pulsar «Rechazado» lista los 3 con código y descripción; los totales no se piden de nuevo; pulsarlo otra vez quita el filtro', async () => {
    await abrir(SEMANA);
    await responder({ items: [], total: 0 });

    contador('RECHAZADO').click();
    await estable();
    expect(url()).toBe(`${SEMANA}&estado=RECHAZADO`);
    const lista = esperarLista();
    expect(lista.request.params.get('estado')).toBe('RECHAZADO');
    lista.flush({ items: [rechazado(1), rechazado(2), rechazado(3)], total: 3 });
    http.expectNone(URL_TOTALES);
    await estable();
    expect(filas()).toHaveLength(3);
    expect(filas()[0]).toContain('2800');
    expect(filas()[0]).toContain('El dato ingresado en el tipo de documento no está permitido');
    expect(filas()[0]).toContain('MIR');
    expect(contador('RECHAZADO').getAttribute('aria-pressed')).toBe('true');

    contador('RECHAZADO').click();
    await estable();
    expect(url()).toBe(SEMANA);
    esperarLista().flush({ items: [], total: 0 });
    http.expectNone(URL_TOTALES);
  });

  it('al recargar conserva filtros, página y estado: van a la lista; los totales sin estado ni página', async () => {
    await abrir(`${SEMANA}&sucursal_id=${SUCURSAL_SUR}&tipo=01&estado=PENDIENTE_ENVIO&vencido=true&pagina=2`);
    const lista = esperarLista();
    const totales = esperarTotales();

    expect(lista.request.params.toString()).toBe(
      `fecha_desde=2026-12-01&fecha_hasta=2026-12-07&sucursal_id=${SUCURSAL_SUR}&tipo=01&estado=PENDIENTE_ENVIO&vencido=true&pagina=2&tamano=50`,
    );
    expect(totales.request.params.toString()).toBe(`fecha_desde=2026-12-01&fecha_hasta=2026-12-07&sucursal_id=${SUCURSAL_SUR}&tipo=01&vencido=true`);
    lista.flush({ items: [], total: 0 });
    totales.flush(TOTALES);
    await estable();
    expect((elemento().querySelector('[data-campo="vencidos"] input') as HTMLInputElement).checked).toBe(true);
    expect(elemento().querySelector('[data-chip="estado"]')?.textContent).toContain('Pendiente de envío');
  });

  it('403 SUCURSAL_FUERA_DE_ALCANCE: avisa «Solo puede consultar su sucursal» y la lista vuelve a la sucursal del usuario', async () => {
    await abrir(`${SEMANA}&sucursal_id=${SUCURSAL_SUR}`);
    const prohibido = { codigo: 'SUCURSAL_FUERA_DE_ALCANCE', mensaje: 'x' };
    esperarLista().flush(prohibido, { status: 403, statusText: 'Forbidden' });
    esperarTotales().flush(prohibido, { status: 403, statusText: 'Forbidden' });
    await estable();

    expect(url()).toBe(`${SEMANA}&sucursal_id=${SUCURSAL_ID}`);
    expect(avisos.advertencia).toHaveBeenCalledWith('Solo puede consultar su sucursal.');
    await responder({ items: [], total: 0 });
  });

  it('Exportar sin aal2 lleva a MFA y vuelve a la lista con sus filtros', async () => {
    await abrir(`${SEMANA}&estado=RECHAZADO`);
    await responder({ items: [], total: 0 });

    (elemento().querySelector('[data-accion="exportar"]') as HTMLButtonElement).click();
    await estable();

    expect(url()).toBe(`${RUTA_MFA}?returnUrl=${SEMANA}&estado=RECHAZADO`);
    http.expectNone((solicitud) => solicitud.url === URL_EXPORTACION);
  });

  it('Exportar con aal2 descarga el XLSX con el filtro de estado; con más de 10 000 filas pide acortar el rango', async () => {
    const crear = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba');
    const liberar = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await abrir(`${SEMANA}&estado=RECHAZADO`, { mfaVigente: true });
    await responder({ items: [], total: 0 });
    const exportar = () => (elemento().querySelector('[data-accion="exportar"]') as HTMLButtonElement).click();

    exportar();
    const descarga = http.expectOne((solicitud) => solicitud.url === URL_EXPORTACION);
    expect(descarga.request.params.get('estado')).toBe('RECHAZADO');
    descarga.flush(new Blob(['x']), { headers: { 'Content-Disposition': 'attachment; filename="comprobantes-20261201-20261207.xlsx"' } });
    await estable();
    expect(clic).toHaveBeenCalledOnce();

    exportar();
    const grande = new Blob([JSON.stringify({ codigo: 'EXPORTACION_DEMASIADO_GRANDE', mensaje: 'x' })], { type: 'application/json' });
    http.expectOne((solicitud) => solicitud.url === URL_EXPORTACION).flush(grande, { status: 422, statusText: 'Unprocessable Entity' });
    await estable();
    await estable();
    expect(avisos.error).toHaveBeenCalledWith('No se pudo exportar', 'Hay más de 10 000 comprobantes con estos filtros. Acorte el rango.');
    crear.mockRestore();
    liberar.mockRestore();
    clic.mockRestore();
  });

  it('sin plat.fe.exportar no hay botón Exportar', async () => {
    await abrir(SEMANA, { permisos: [PERMISOS_FE_UI.monitorear] });
    await responder({ items: [], total: 0 });

    expect(elemento().querySelector('[data-accion="exportar"]')).toBeNull();
  });

  describe('Registro de ventas (spec 119b)', () => {
    const CON_REGISTRO = [PERMISOS_FE_UI.monitorear, PERMISOS_FE_UI.registroVentas];
    const FILTRADA = `${SEMANA}&estado=RECHAZADO`;
    const botonRegistro = () => elemento().querySelector('[data-accion="registro-ventas"]') as HTMLButtonElement | null;

    it('con plat.fe.registro_ventas aparece «Registro de ventas»', async () => {
      await abrir(SEMANA, { permisos: CON_REGISTRO });
      await responder({ items: [], total: 0 });

      expect(botonRegistro()?.textContent).toContain('Registro de ventas');
    });

    it('sin plat.fe.registro_ventas no aparece', async () => {
      await abrir(SEMANA);
      await responder({ items: [], total: 0 });

      expect(botonRegistro()).toBeNull();
    });

    it('sin aal2 lleva a MFA con vuelta a la lista filtrada y `?accion=registro-ventas`', async () => {
      await abrir(FILTRADA, { permisos: CON_REGISTRO });
      await responder({ items: [], total: 0 });

      botonRegistro()?.click();
      await estable();

      expect(url()).toBe(`${RUTA_MFA}?returnUrl=${FILTRADA}&accion=registro-ventas`);
      expect(panel.abrir).not.toHaveBeenCalled();
    });

    it('con aal2 abre el panel lateral con la fecha de hoy', async () => {
      await abrir(SEMANA, { permisos: CON_REGISTRO, mfaVigente: true });
      await responder({ items: [], total: 0 });

      botonRegistro()?.click();
      await estable();

      expect(panel.abrir).toHaveBeenCalledWith(PanelRegistroVentasComponent, { datos: { hoy: expect.any(Date), urlEmisores: expect.stringMatching(/\/emisores$/) } });
    });

    it('al volver de MFA abre el panel, conserva los filtros y quita `accion` de la URL', async () => {
      await abrir(`${FILTRADA}&accion=registro-ventas`, { permisos: CON_REGISTRO, mfaVigente: true });
      await responder({ items: [], total: 0 });

      expect(url()).toBe(FILTRADA);
      expect(panel.abrir).toHaveBeenCalledOnce();
    });

    it('al volver con `accion` sin el permiso, la quita y no abre el panel', async () => {
      await abrir(`${SEMANA}&accion=registro-ventas`, { mfaVigente: true });
      await responder({ items: [], total: 0 });

      expect(url()).toBe(SEMANA);
      expect(panel.abrir).not.toHaveBeenCalled();
    });

    it('si el MFA vence con el panel abierto, lleva a MFA y vuelve con `?accion=registro-ventas`', async () => {
      await abrir(FILTRADA, { permisos: CON_REGISTRO, mfaVigente: true });
      await responder({ items: [], total: 0 });
      botonRegistro()?.click();
      await estable();

      cierrePanel.next(CIERRE_POR_MFA);
      await estable();

      expect(url()).toBe(`${RUTA_MFA}?returnUrl=${FILTRADA}&accion=registro-ventas`);
    });

    it('cerrar el panel sin más no navega', async () => {
      await abrir(SEMANA, { permisos: CON_REGISTRO, mfaVigente: true });
      await responder({ items: [], total: 0 });
      botonRegistro()?.click();
      await estable();

      cierrePanel.next(undefined);
      await estable();

      expect(url()).toBe(SEMANA);
    });
  });

  it('la fila abre el detalle', async () => {
    await abrir(SEMANA);
    await responder({ items: [rechazado(1)], total: 1 });

    (elemento().querySelector('tr[mat-row] a') as HTMLAnchorElement).click();
    await estable();

    expect(url()).toBe('/admin/fe/monitor/c-1');
  });
});
