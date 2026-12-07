import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { COMPROBANTE_ID, respuestaDetalleDePrueba, SUCURSAL_ID } from '../../../testing/comprobante-de-prueba';
import { DobleSesion } from '../../../testing/doble-sesion';
import { API_URL } from '../../../testing/http-de-prueba';
import type { DetalleMonitorRespuesta } from '../../models/comprobante-monitor';
import { ESTADO_RETORNO_MONITOR } from '../../models/filtro-monitor';
import { MENSAJES_DETALLE_MONITOR } from '../../models/mensajes-monitor';
import { aDetalleMonitor } from '../../models/comprobante-monitor';
import type { NotaCreditoEmitida } from '../../models/nota-credito';
import { PERMISOS_FE_UI } from '../../models/permisos-fe';
import { SeguimientoReenvioService, type EstadoSeguimientoReenvio } from '../../services/seguimiento-reenvio.service';
import { MonitorDetallePage } from './monitor-detalle.page';

const LISTA = '/admin/fe/monitor';
const LISTA_FILTRADA = `${LISTA}?fecha_desde=2026-12-01&fecha_hasta=2026-12-07&estado=RECHAZADO`;
const DETALLE = `${LISTA}/${COMPROBANTE_ID}`;
const URL_DETALLE = `${API_URL}/fe/monitor/comprobantes/${COMPROBANTE_ID}`;
const URL_REENVIO = `${URL_DETALLE}/reenvio`;
const URL_BAJA = `${API_URL}/fe/comprobantes/${COMPROBANTE_ID}/baja`;
const RUTA_MFA = '/auth/mfa';
const MOTIVO = 'Se emitió por error';
const SUCURSALES = [{ id: SUCURSAL_ID, empresaId: 'e-1', codigo: 'MIR', nombre: 'Miraflores' }];

const RECHAZADO = respuestaDetalleDePrueba({
  estado: 'RECHAZADO',
  codigo_respuesta: '2800',
  descripcion_respuesta: 'El dato ingresado en el tipo de documento no está permitido',
  respondido_en: '2026-12-03T15:44:00.000Z',
  proximo_intento_en: null,
  tiene_cdr: true,
});
const ACEPTADO = respuestaDetalleDePrueba({ estado: 'ACEPTADO', codigo_respuesta: '0', descripcion_respuesta: 'La Factura ha sido aceptada', tiene_cdr: true });

@Component({ selector: 'vit-destino-monitor-detalle', template: '' })
class Destino {}

interface OpcionesConfiguracion {
  permisos?: string[];
  mfaVigente?: boolean;
}

describe('MonitorDetallePage (specs 58 y 58b)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let seguimiento: Subject<EstadoSeguimientoReenvio>;
  let cierrePanel: Subject<NotaCreditoEmitida | undefined>;
  let panel: { abrir: ReturnType<typeof vi.fn> };
  let avisos: {
    confirmar: ReturnType<typeof vi.fn>;
    confirmarDestructiva: ReturnType<typeof vi.fn>;
    toast: ReturnType<typeof vi.fn>;
    exito: ReturnType<typeof vi.fn>;
    advertencia: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const expandida = (seccion: string) => elemento().querySelector(`[data-seccion="${seccion}"] [aria-expanded]`)?.getAttribute('aria-expanded');
  const archivo = (nombre: string) => elemento().querySelector(`[data-archivo="${nombre}"]`) as HTMLButtonElement | null;
  const accion = (nombre: string) => elemento().querySelector(`[data-accion="${nombre}"]`) as HTMLButtonElement | null;

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await harness.fixture.whenStable();
  }

  function configurar({ permisos = [PERMISOS_FE_UI.monitorear, PERMISOS_FE_UI.pdf], mfaVigente = false }: OpcionesConfiguracion = {}): void {
    const sesion = new DobleSesion();
    sesion.contexto.set({ permisos, mfaVigente, sucursales: SUCURSALES, sucursalActual: SUCURSAL_ID });
    seguimiento = new Subject();
    cierrePanel = new Subject();
    panel = { abrir: vi.fn(() => ({ afterClosed: () => cierrePanel })) };
    avisos = {
      confirmar: vi.fn(async () => true),
      confirmarDestructiva: vi.fn(async () => ({ confirmado: true, motivo: `  ${MOTIVO} ` })),
      toast: vi.fn(),
      exito: vi.fn(async () => undefined),
      advertencia: vi.fn(async () => undefined),
      error: vi.fn(async () => undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'admin/fe/monitor/:comprobanteId', component: MonitorDetallePage },
          { path: '**', component: Destino },
        ]),
        { provide: SesionService, useValue: sesion },
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL, rutas: { mfa: RUTA_MFA } } },
        { provide: AvisosService, useValue: avisos },
        { provide: PanelLateralService, useValue: panel },
        { provide: SeguimientoReenvioService, useValue: { seguir: vi.fn(() => seguimiento) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  }

  async function responder(cuerpo: object, estado = 200): Promise<void> {
    http.expectOne(URL_DETALLE).flush(cuerpo, { status: estado, statusText: estado === 200 ? 'OK' : 'Error' });
    await estable();
  }

  async function abrir(respuesta: DetalleMonitorRespuesta, opciones?: OpcionesConfiguracion): Promise<void> {
    configurar(opciones);
    harness = await RouterTestingHarness.create(DETALLE);
    await responder(respuesta);
  }

  afterEach(() => http.verify());

  it('encabezado con serie-número, estado y «Factura · emitida el 03/12/26 · MIR · Miraflores»', async () => {
    await abrir(respuestaDetalleDePrueba({ vencido: true }));

    expect(elemento().querySelector('h1')?.textContent).toContain('F001-00000123');
    expect(elemento().querySelector('[data-chip="estado"]')?.textContent).toContain('Pendiente de envío');
    expect(elemento().querySelector('[data-chip="vencido"]')).not.toBeNull();
    expect(elemento().querySelector('header p')?.textContent).toContain('Factura · emitida el 03/12/26 · MIR · Miraflores');
  });

  it('un rechazado abre con «Respuesta de SUNAT» expandida, la franja de rechazo y el código', async () => {
    await abrir(RECHAZADO);

    expect(expandida('respuesta')).toBe('true');
    expect(expandida('comprobante')).toBe('false');
    expect(expandida('envios')).toBe('false');
    expect(elemento().querySelector('[data-franja="rechazo"]')?.textContent).toContain(MENSAJES_DETALLE_MONITOR.franjaRechazo);
    expect(elemento().querySelector('[data-prueba="codigo"]')?.textContent).toContain('2800');
  });

  it('un pendiente abre con «Envíos» expandida y el resumen de intentos con el próximo', async () => {
    await abrir(respuestaDetalleDePrueba());

    expect(expandida('envios')).toBe('true');
    expect(expandida('respuesta')).toBe('false');
    expect(elemento().querySelector('[data-seccion="respuesta"]')?.textContent).toContain(MENSAJES_DETALLE_MONITOR.sinRespuesta);
    expect(elemento().querySelector('[data-franja="rechazo"]')).toBeNull();
  });

  it('un aceptado abre con «Comprobante» expandida', async () => {
    await abrir(ACEPTADO);

    expect(expandida('comprobante')).toBe('true');
    expect(elemento().querySelector('[data-seccion="comprobante"]')?.textContent).toContain('S/ 236,00');
  });

  it('sin CDR su botón queda deshabilitado con «CDR aún no disponible»; con plat.fe.pdf hay PDF A4', async () => {
    await abrir(respuestaDetalleDePrueba());

    expect(archivo('xml')?.disabled).toBe(false);
    expect(archivo('cdr')?.disabled).toBe(true);
    expect(archivo('cdr')?.textContent).toContain(MENSAJES_DETALLE_MONITOR.cdrNoDisponible);
    expect(archivo('pdf')?.textContent).toContain(MENSAJES_DETALLE_MONITOR.pdf);
  });

  it('sin plat.fe.pdf no hay botón PDF', async () => {
    await abrir(ACEPTADO, { permisos: [PERMISOS_FE_UI.monitorear] });

    expect(archivo('cdr')?.disabled).toBe(false);
    expect(archivo('pdf')).toBeNull();
  });

  it('un 404 muestra el mensaje y no pinta el detalle', async () => {
    configurar();
    harness = await RouterTestingHarness.create(DETALLE);
    await responder({ codigo: 'COMPROBANTE_NO_ENCONTRADO', mensaje: 'x' }, 404);

    expect(elemento().querySelector('[data-error="carga"]')).not.toBeNull();
    expect(elemento().querySelector('h1')).toBeNull();
  });

  it('«Volver» regresa a la lista con los filtros con que se entró', async () => {
    configurar();
    harness = await RouterTestingHarness.create(LISTA_FILTRADA);
    await TestBed.inject(Router).navigateByUrl(DETALLE, { state: { [ESTADO_RETORNO_MONITOR]: LISTA_FILTRADA } });
    await responder(RECHAZADO);

    expect(elemento().querySelector('[data-accion="volver"]')?.getAttribute('href')).toBe(LISTA_FILTRADA);
  });

  it('«Volver» con una URL ajena en el state va a la lista sola', async () => {
    configurar();
    harness = await RouterTestingHarness.create(LISTA_FILTRADA);
    await TestBed.inject(Router).navigateByUrl(DETALLE, { state: { [ESTADO_RETORNO_MONITOR]: '/admin/usuarios?x=1' } });
    await responder(RECHAZADO);

    expect(elemento().querySelector('[data-accion="volver"]')?.getAttribute('href')).toBe(LISTA);
  });

  describe('acciones', () => {
    const TODAS = [PERMISOS_FE_UI.monitorear, PERMISOS_FE_UI.reenviar, PERMISOS_FE_UI.baja];

    it('TR-CA-160 (UI): un rechazado no muestra «Reenviar» ni «Comunicar baja»; «Actualizar» sí', async () => {
      await abrir(RECHAZADO, { permisos: TODAS });

      expect(accion('reenviar')).toBeNull();
      expect(accion('baja')).toBeNull();
      expect(accion('actualizar')).not.toBeNull();
    });

    it('un pendiente por resumen diario no muestra «Reenviar»', async () => {
      await abrir(respuestaDetalleDePrueba({ tipo: '03', numero: 'B001-00000007', modo_envio: 'RESUMEN' }), { permisos: TODAS });

      expect(accion('reenviar')).toBeNull();
    });

    it('«Actualizar» vuelve a pedir el detalle', async () => {
      await abrir(respuestaDetalleDePrueba(), { permisos: TODAS });

      accion('actualizar')?.click();
      await responder(ACEPTADO);

      expect(elemento().querySelector('[data-chip="estado"]')?.textContent).toContain('Aceptado');
    });

    it('Reenviar confirma, avisa «Reenvío encolado» y el detalle cambia de estado sin recargar', async () => {
      await abrir(respuestaDetalleDePrueba(), { permisos: TODAS });

      accion('reenviar')?.click();
      await estable();
      expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Reenviar F001-00000123 a SUNAT?' }));
      http.expectOne(URL_REENVIO).flush(null, { status: 202, statusText: 'Accepted' });
      await estable();
      expect(avisos.toast).toHaveBeenCalledWith('exito', 'Reenvío encolado');
      expect(elemento().querySelector('[data-franja="seguimiento"]')?.textContent).toContain('(1 de 12)');
      expect(accion('reenviar')?.disabled).toBe(true);

      seguimiento.next({ detalle: aDetalleMonitor(ACEPTADO), consulta: 3, agotado: false });
      seguimiento.complete();
      await estable();
      expect(elemento().querySelector('[data-chip="estado"]')?.textContent).toContain('Aceptado');
      expect(elemento().querySelector('[data-franja="seguimiento"]')).toBeNull();
      expect(expandida('comprobante')).toBe('true');
    });

    it('si el minuto pasa sin cambio, avisa que siga con «Actualizar»', async () => {
      await abrir(respuestaDetalleDePrueba(), { permisos: TODAS });
      accion('reenviar')?.click();
      await estable();
      http.expectOne(URL_REENVIO).flush(null, { status: 202, statusText: 'Accepted' });
      await estable();

      seguimiento.next({ detalle: aDetalleMonitor(respuestaDetalleDePrueba()), consulta: 12, agotado: true });
      seguimiento.complete();
      await estable();

      expect(avisos.toast).toHaveBeenLastCalledWith('info', 'Sigue pendiente. Pulse Actualizar en un momento.');
    });

    it('Reenviar con 422 muestra el mensaje de la API y no sigue', async () => {
      await abrir(respuestaDetalleDePrueba(), { permisos: TODAS });
      accion('reenviar')?.click();
      await estable();
      http.expectOne(URL_REENVIO).flush({ codigo: 'COMPROBANTE_NO_REENVIABLE', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });
      await estable();

      expect(avisos.error).toHaveBeenCalledOnce();
      expect(elemento().querySelector('[data-franja="seguimiento"]')).toBeNull();
    });

    it('«Comunicar baja» sin aal2 va a MFA y vuelve al detalle', async () => {
      await abrir(ACEPTADO, { permisos: TODAS });

      accion('baja')?.click();
      await estable();

      expect(decodeURIComponent(TestBed.inject(Router).url)).toBe(`${RUTA_MFA}?returnUrl=${DETALLE}`);
      expect(avisos.confirmarDestructiva).not.toHaveBeenCalled();
    });

    it('«Comunicar baja» pide un motivo de 5 a 100, lo envía recortado, avisa y recarga el detalle', async () => {
      await abrir(ACEPTADO, { permisos: TODAS, mfaVigente: true });

      accion('baja')?.click();
      await estable();
      expect(avisos.confirmarDestructiva).toHaveBeenCalledWith(
        expect.objectContaining({ titulo: '¿Comunicar la baja de F001-00000123?', pedirMotivo: true, longitudMinimaMotivo: 5, longitudMaximaMotivo: 100 }),
      );
      const baja = http.expectOne(URL_BAJA);
      expect(baja.request.body).toEqual({ motivo: MOTIVO });
      baja.flush(null, { status: 202, statusText: 'Accepted' });
      await estable();
      await estable();

      expect(avisos.exito).toHaveBeenCalledWith('Baja solicitada. El comprobante quedará anulado cuando SUNAT la acepte.');
      await responder(ACEPTADO);
    });

    it('con el plazo de baja vencido avisa que emita una nota de crédito tipo 01', async () => {
      await abrir(ACEPTADO, { permisos: TODAS, mfaVigente: true });

      accion('baja')?.click();
      await estable();
      http.expectOne(URL_BAJA).flush({ codigo: 'PLAZO_BAJA_VENCIDO', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });
      await estable();

      expect(avisos.advertencia).toHaveBeenCalledWith('No se pudo comunicar la baja', 'El plazo para dar de baja venció. Emita una nota de crédito tipo 01.');
    });

    it('cancelar la confirmación de la baja no envía nada', async () => {
      await abrir(ACEPTADO, { permisos: TODAS, mfaVigente: true });
      avisos.confirmarDestructiva.mockResolvedValueOnce({ confirmado: false });

      accion('baja')?.click();
      await estable();

      http.expectNone(URL_BAJA);
    });
  });

  describe('nota de crédito (spec 58b)', () => {
    const CON_NOTA = [PERMISOS_FE_UI.monitorear, PERMISOS_FE_UI.baja, PERMISOS_FE_UI.notaCredito];
    const NOTA_ID = '0193f3a0-0000-7000-8000-000000000777';
    const url = () => decodeURIComponent(TestBed.inject(Router).url);
    const tipoPedidoDelPanel = () => (panel.abrir.mock.calls[0][1] as { datos: { tipoPedido: string | null } }).datos.tipoPedido;

    it('la acción «Nota de crédito» aparece en una factura aceptada con plat.fe.nota_credito', async () => {
      await abrir(ACEPTADO, { permisos: CON_NOTA });

      expect(accion('nota-credito')?.textContent).toContain('Nota de crédito');
    });

    it('sin el permiso, o sobre una nota, no aparece', async () => {
      await abrir(ACEPTADO, { permisos: [PERMISOS_FE_UI.monitorear] });
      expect(accion('nota-credito')).toBeNull();
      TestBed.resetTestingModule();

      await abrir(respuestaDetalleDePrueba({ tipo: '07', numero: 'FC01-00000003', estado: 'ACEPTADO' }), { permisos: CON_NOTA });
      expect(accion('nota-credito')).toBeNull();
    });

    it('sin aal2 lleva a MFA con vuelta a `?accion=nota-credito`', async () => {
      await abrir(ACEPTADO, { permisos: CON_NOTA });

      accion('nota-credito')?.click();
      await estable();

      expect(url()).toBe(`${RUTA_MFA}?returnUrl=${DETALLE}?accion=nota-credito`);
      expect(panel.abrir).not.toHaveBeenCalled();
    });

    it('con aal2 abre el panel con el detalle, sin tipo pedido', async () => {
      await abrir(ACEPTADO, { permisos: CON_NOTA, mfaVigente: true });

      accion('nota-credito')?.click();
      await estable();

      expect(panel.abrir).toHaveBeenCalledOnce();
      expect(tipoPedidoDelPanel()).toBeNull();
    });

    it('al volver de MFA abre el panel y quita `accion` de la URL', async () => {
      configurar({ permisos: CON_NOTA, mfaVigente: true });
      harness = await RouterTestingHarness.create(`${DETALLE}?accion=nota-credito`);
      await responder(ACEPTADO);
      await estable();

      expect(panel.abrir).toHaveBeenCalledOnce();
      expect(url()).toBe(DETALLE);
    });

    it('con `&tipo=01` el panel abre con la NC 01 pedida', async () => {
      configurar({ permisos: CON_NOTA, mfaVigente: true });
      harness = await RouterTestingHarness.create(`${DETALLE}?accion=nota-credito&tipo=01`);
      await responder(ACEPTADO);
      await estable();

      expect(tipoPedidoDelPanel()).toBe('01');
      expect(url()).toBe(DETALLE);
    });

    it('con el plazo de baja vencido, «Emitir NC 01» abre el panel con la NC 01', async () => {
      await abrir(ACEPTADO, { permisos: CON_NOTA, mfaVigente: true });

      accion('baja')?.click();
      await estable();
      http.expectOne(URL_BAJA).flush({ codigo: 'PLAZO_BAJA_VENCIDO', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });
      await estable();

      expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ textoConfirmar: 'Emitir NC 01', texto: 'El plazo para dar de baja venció. Emita una nota de crédito tipo 01.' }));
      expect(tipoPedidoDelPanel()).toBe('01');
    });

    it('al emitir avisa «Nota de crédito FC01-00000012 emitida» y va al detalle de la nota', async () => {
      await abrir(ACEPTADO, { permisos: CON_NOTA, mfaVigente: true });
      accion('nota-credito')?.click();
      await estable();

      cierrePanel.next({ comprobanteId: NOTA_ID, numero: 'FC01-00000012' });
      cierrePanel.complete();
      await estable();

      expect(avisos.toast).toHaveBeenCalledWith('exito', 'Nota de crédito FC01-00000012 emitida');
      expect(url()).toBe(`${LISTA}/${NOTA_ID}`);
      http.expectOne(`${API_URL}/fe/monitor/comprobantes/${NOTA_ID}`).flush(respuestaDetalleDePrueba({ id: NOTA_ID, tipo: '07', numero: 'FC01-00000012' }));
      await estable();
      expect(elemento().querySelector('h1')?.textContent).toContain('FC01-00000012');
    });

    it('cerrar el panel sin emitir se queda en el detalle', async () => {
      await abrir(ACEPTADO, { permisos: CON_NOTA, mfaVigente: true });
      accion('nota-credito')?.click();
      await estable();

      cierrePanel.next(undefined);
      cierrePanel.complete();
      await estable();

      expect(avisos.toast).not.toHaveBeenCalled();
      expect(url()).toBe(DETALLE);
    });
  });
});
