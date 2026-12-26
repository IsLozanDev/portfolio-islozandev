import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ArchivosCliente } from '@vitrina/plataforma/archivos-ui';
import { CONFIG_AUTH, SesionService } from '@vitrina/shared/auth';
import { AccionSensibleService } from '@vitrina/shared/shell';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { aSolicitudArcoDetalle } from '../../models/solicitud-arco';
import { PERMISOS_ARCO_UI } from '../../models/permisos-arco';
import { DobleArcoCliente, solicitudDetalle } from '../../../testing/doble-arco';
import { DobleSesion } from '../../../testing/doble-sesion';
import {
  aporteDePrueba,
  cancelacionCompletaDePrueba,
  cancelacionConErrorDePrueba,
  cancelacionDePrueba,
  DATOS_APORTE_AUD,
  ID_COMPILADO,
  ID_DOCUMENTO,
  ID_PERSONA,
  ID_SOLICITUD,
} from '../../../testing/solicitudes-de-prueba';
import { PanelDecidirArcoComponent } from '../../components/panel-decidir-arco/panel-decidir-arco.component';
import { PanelProrrogarArcoComponent } from '../../components/panel-prorrogar-arco/panel-prorrogar-arco.component';
import { aErrorArco } from '../../models/error-arco';
import type { ResultadoPanelArco } from '../../models/resultado-panel-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { ArcoDetallePage } from './arco-detalle.page';

const URL_FIRMADA = 'https://storage.test/archivo?token=firma';

@Component({ selector: 'vit-destino-arco', template: '' })
class Destino {}

describe('ArcoDetallePage (spec 67)', () => {
  let harness: RouterTestingHarness;
  let cliente: DobleArcoCliente;
  let archivos: { urlDescarga: ReturnType<typeof vi.fn> };
  let avisos: Record<'confirmar' | 'confirmarDestructiva' | 'toast' | 'exito' | 'advertencia', ReturnType<typeof vi.fn>>;
  let panel: { abrir: ReturnType<typeof vi.fn> };
  let accionSensible: { exigirMfa: ReturnType<typeof vi.fn> };
  let sesion: DobleSesion;

  /** El panel se cierra en seguida con este resultado. */
  function cerrarPanelCon(resultado: ResultadoPanelArco | undefined): void {
    panel.abrir.mockReturnValue({ afterClosed: () => of(resultado) });
  }

  async function pulsar(accion: string): Promise<void> {
    (elemento().querySelector(`[data-accion="${accion}"]`) as HTMLButtonElement).click();
    await estable();
    await estable();
  }

  const accionesVisibles = () => [...elemento().querySelectorAll('[data-prueba="acciones"] [data-accion]')].map((boton) => boton.getAttribute('data-accion'));

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const texto = (selector: string) => elemento().querySelector(selector)?.textContent?.trim();
  const expandida = (seccion: string) =>
    elemento().querySelector(`[data-seccion="${seccion}"] > section > .cabecera button`)?.getAttribute('aria-expanded');

  async function estable(): Promise<void> {
    await Promise.resolve();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
  }

  async function abrir(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/arco/:id', component: ArcoDetallePage },
          { path: '**', component: Destino },
        ]),
        { provide: ArcoCliente, useValue: cliente },
        { provide: ArchivosCliente, useValue: archivos },
        { provide: AvisosService, useValue: avisos },
        { provide: PanelLateralService, useValue: panel },
        { provide: AccionSensibleService, useValue: accionSensible },
        { provide: SesionService, useValue: sesion },
        { provide: CONFIG_AUTH, useValue: { apiUrl: 'https://api.test/v1', rutas: { prohibido: '/403' } } },
      ],
    });
    harness = await RouterTestingHarness.create(`/admin/arco/${ID_SOLICITUD}`);
    await estable();
    await estable();
  }

  beforeEach(() => {
    cliente = new DobleArcoCliente();
    archivos = { urlDescarga: vi.fn(async () => ({ url: URL_FIRMADA, expiraEn: new Date() })) };
    avisos = {
      confirmar: vi.fn(async () => true),
      confirmarDestructiva: vi.fn(async () => ({ confirmado: true, motivo: null })),
      toast: vi.fn(),
      exito: vi.fn(async () => undefined),
      advertencia: vi.fn(async () => undefined),
    };
    panel = { abrir: vi.fn() };
    accionSensible = { exigirMfa: vi.fn(async () => true) };
    sesion = new DobleSesion().conPermisos(PERMISOS_ARCO_UI.atender, PERMISOS_ARCO_UI.cancelar);
    cerrarPanelCon(undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('REGISTRADA: encabezado con número, derecho, estado y plazo, y la sección «Solicitud» abierta', async () => {
    await abrir();

    expect(cliente.consultar).toHaveBeenCalledWith(ID_SOLICITUD);
    expect([texto('[data-prueba="numero"]'), texto('[data-prueba="derecho"]'), texto('[data-chip="estado"]')]).toEqual([
      'ARCO-2026-00001',
      'Acceso',
      'Registrada',
    ]);
    expect(texto('vit-chip-plazo-arco')).toBe('Quedan 20 días hábiles');
    expect(['solicitud', 'titular', 'aportes', 'decision'].map(expandida)).toEqual(['true', 'false', 'false', 'false']);
    expect(texto('[data-prueba="sin-aportes"]')).toBe('Los aportes se recolectan al iniciar la atención.');
  });

  it('EN_ATENCION sin decisión: abre «Aportes»; PER y AUD con su chip y sus datos legibles, y el aviso de AUD truncado', async () => {
    cliente.consultar.mockResolvedValue(
      solicitudDetalle({
        estado: 'EN_ATENCION',
        aportes: [
          aporteDePrueba(),
          aporteDePrueba({ aportante: 'AUD', datos: { ...DATOS_APORTE_AUD, truncado: true } }),
          aporteDePrueba({ aportante: 'POS', estado: 'ERROR', aportado_en: null, intentos: 3, datos: null }),
        ],
      }),
    );
    await abrir();

    expect(['solicitud', 'aportes', 'decision'].map(expandida)).toEqual(['false', 'true', 'false']);
    const chips = [...elemento().querySelectorAll('[data-chip="estado-aporte"]')].map((chip) => chip.textContent?.trim());
    expect(chips).toEqual(['Aportado', 'Aportado', 'Error']);
    expect(elemento().querySelectorAll('[data-aporte="PER"] [data-bloque="contactos"] tbody tr')).toHaveLength(2);
    expect(texto('[data-aporte="AUD"] [data-aviso="truncado"]')).toContain('Se muestran los últimos 5 000 accesos');
    expect(elemento().querySelector('[data-aporte="POS"] vit-vista-datos-aporte')).toBeNull();
  });

  it('RESPONDIDA: abre «Decisión y respuesta» y descarga el compilado por ARC', async () => {
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    cliente.consultar.mockResolvedValue(
      solicitudDetalle({
        estado: 'RESPONDIDA',
        decision: 'PROCEDE',
        fundamento: 'Se entrega la información que guardamos del titular',
        decidida_en: '2026-10-20T15:00:00Z',
        respondida_en: '2026-10-21',
        compilado_archivo_id: ID_COMPILADO,
      }),
    );
    await abrir();

    expect(expandida('decision')).toBe('true');
    expect([texto('[data-prueba="decision"]'), texto('[data-prueba="respondida"]')]).toEqual(['Procede', '21/10/2026']);
    expect(elemento().querySelector('[data-prueba="ejecutada"]')).toBeNull();

    (elemento().querySelector('[data-accion="descargar-compilado"]') as HTMLButtonElement).click();
    await estable();

    expect(archivos.urlDescarga).toHaveBeenCalledWith(ID_COMPILADO);
    expect(clic).toHaveBeenCalledTimes(1);
  });

  it('titular: enlace a la ficha si hay persona y descarga del documento; un fallo de la descarga se avisa', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await abrir();

    expect(elemento().querySelector('[data-accion="ver-ficha"]')?.getAttribute('href')).toBe(`/admin/personas/${ID_PERSONA}`);
    archivos.urlDescarga.mockRejectedValueOnce(new HttpErrorResponse({ status: 403, error: { codigo: 'SIN_PERMISO', mensaje: 'No puede descargar este archivo' } }));
    (elemento().querySelector('[data-accion="descargar-documento"]') as HTMLButtonElement).click();
    await estable();

    expect(archivos.urlDescarga).toHaveBeenCalledWith(ID_DOCUMENTO);
    expect(texto('[data-error="descarga"]')).toBe('No puede descargar este archivo');
  });

  it('sin persona enlazada no hay enlace a la ficha; prórroga y vencimiento original a la vista', async () => {
    cliente.consultar.mockResolvedValue(
      solicitudDetalle({
        estado: 'EN_ATENCION',
        decision: 'PROCEDE',
        persona_titular_id: null,
        prorrogada: true,
        prorroga_justificacion: 'Hay que revisar los archivos físicos de la sede',
        prorrogada_en: '2026-10-15T15:00:00Z',
        vence_original_en: '2026-11-04',
        vence_en: '2026-12-03',
      }),
    );
    await abrir();

    expect(elemento().querySelector('[data-accion="ver-ficha"]')).toBeNull();
    expect([texto('[data-prueba="vence"]'), texto('[data-prueba="vence-original"]')]).toEqual(['03/12/2026', '04/11/2026']);
    expect(texto('[data-prueba="prorroga"]')).toContain('Hay que revisar los archivos físicos de la sede');
    expect(texto('vit-chip-plazo-arco')).toContain('Prorrogada');
  });

  it('un 404 muestra que no existe', async () => {
    cliente.consultar.mockRejectedValueOnce(new HttpErrorResponse({ status: 404, error: { codigo: 'SOLICITUD_ARCO_NO_ENCONTRADA', mensaje: 'No existe' } }));
    await abrir();
    expect(elemento().querySelector('[data-prueba="no-existe"]')).not.toBeNull();
  });

  it('un 403 va a la página de sin permiso', async () => {
    cliente.consultar.mockRejectedValueOnce(new HttpErrorResponse({ status: 403, error: { codigo: 'SIN_PERMISO', mensaje: 'Sin permiso' } }));
    await abrir();
    expect(TestBed.inject(Router).url).toBe('/403');
  });
  describe('acciones (spec 67)', () => {
    it('REGISTRADA ofrece iniciar la atención y prorrogar; al confirmar inicia con la versión, avisa y abre «Aportes»', async () => {
      cliente.iniciarAtencion.mockResolvedValue(solicitudDetalle({ estado: 'EN_ATENCION', version: 2, aportes: [aporteDePrueba()] }));
      await abrir();
      expect(accionesVisibles()).toEqual(['iniciar-atencion', 'prorrogar']);

      await pulsar('iniciar-atencion');

      expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Iniciar la atención de ARCO-2026-00001?' }));
      expect(cliente.iniciarAtencion).toHaveBeenCalledWith(ID_SOLICITUD, 1);
      expect(avisos.toast).toHaveBeenCalledWith('exito', 'Atención iniciada');
      expect(texto('[data-chip="estado"]')).toBe('En atención');
      expect(expandida('aportes')).toBe('true');
      expect(accionesVisibles()).toEqual(['decidir', 'prorrogar']);
    });

    it('sin confirmar no llama a la API', async () => {
      avisos.confirmar.mockResolvedValue(false);
      await abrir();
      await pulsar('iniciar-atencion');
      expect(cliente.iniciarAtencion).not.toHaveBeenCalled();
    });

    it('con un aporte en ERROR ofrece reintentar, que vuelve a pedir la atención', async () => {
      cliente.consultar.mockResolvedValue(solicitudDetalle({ estado: 'EN_ATENCION', version: 3, aportes: [aporteDePrueba({ estado: 'ERROR', datos: null })] }));
      await abrir();
      await pulsar('reintentar-aportes');
      expect(cliente.iniciarAtencion).toHaveBeenCalledWith(ID_SOLICITUD, 3);
      expect(avisos.toast).toHaveBeenCalledWith('exito', 'Aportes reintentados');
    });

    it('responder avisa cuando el titular no tiene correo', async () => {
      cliente.consultar.mockResolvedValue(
        solicitudDetalle({ estado: 'EN_ATENCION', decision: 'PROCEDE', titular: { tipo_documento: 'DNI', numero_documento: '45678912', nombre: 'Juana Quispe', correo: null } }),
      );
      await abrir();
      await pulsar('responder');
      expect(avisos.confirmar).toHaveBeenCalledWith(
        expect.objectContaining({ texto: 'El titular no tiene correo: la respuesta y el compilado se entregan a mano.' }),
      );
      expect(cliente.responder).toHaveBeenCalledWith(ID_SOLICITUD, 1);
    });

    it('marcar ejecutada confirma «el cambio se hizo en los sistemas»; un 409 avisa que la solicitud cambió y recarga', async () => {
      cliente.consultar.mockResolvedValue(solicitudDetalle({ estado: 'EN_EJECUCION', derecho: 'RECTIFICACION', decision: 'PROCEDE' }));
      cliente.marcarEjecutada.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { codigo: 'CONFLICTO_VERSION', mensaje: 'Cambió' } }));
      await abrir();
      expect(accionesVisibles()).toEqual(['marcar-ejecutada', 'prorrogar']);

      await pulsar('marcar-ejecutada');

      expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ texto: 'Confirmo que el cambio se hizo en los sistemas.' }));
      expect(avisos.advertencia).toHaveBeenCalledWith('La solicitud cambió. Se cargó la versión actual.');
      expect(cliente.consultar).toHaveBeenCalledTimes(2);
    });

    it('otro error de un paso se muestra arriba, sin recargar', async () => {
      cliente.iniciarAtencion.mockRejectedValueOnce(new HttpErrorResponse({ status: 503, error: { codigo: 'APORTANTES_NO_DISPONIBLES', mensaje: 'No responden los sistemas' } }));
      await abrir();
      await pulsar('iniciar-atencion');
      expect(texto('[data-error="api"]')).toBe('No responden los sistemas');
      expect(cliente.consultar).toHaveBeenCalledTimes(1);
    });

    it('«Decidir» abre su panel con la solicitud y toma la que devuelve', async () => {
      const enAtencion = solicitudDetalle({ estado: 'EN_ATENCION' });
      cliente.consultar.mockResolvedValue(enAtencion);
      cerrarPanelCon({ tipo: 'hecho', solicitud: solicitudDetalle({ estado: 'EN_ATENCION', decision: 'PROCEDE' }) });
      await abrir();

      await pulsar('decidir');

      expect(panel.abrir).toHaveBeenCalledWith(PanelDecidirArcoComponent, { datos: { solicitud: enAtencion } });
      expect(avisos.toast).toHaveBeenCalledWith('exito', 'Decisión registrada');
      expect(texto('[data-prueba="decision"]')).toBe('Procede');
      expect(accionesVisibles()).toContain('responder');
    });

    it('«Prorrogar» muestra el vencimiento nuevo al volver del panel', async () => {
      cerrarPanelCon({ tipo: 'hecho', solicitud: solicitudDetalle({ prorrogada: true, vence_en: '2026-12-03', vence_original_en: '2026-11-04' }) });
      await abrir();

      await pulsar('prorrogar');

      expect(panel.abrir).toHaveBeenCalledWith(PanelProrrogarArcoComponent, expect.anything());
      expect(avisos.exito).toHaveBeenCalledWith('Plazo prorrogado', 'Vence el 03/12/2026.');
      expect(accionesVisibles()).not.toContain('prorrogar');
    });

    it('un panel que cierra con 403 lleva a la página de sin permiso', async () => {
      const prohibido = aErrorArco(new HttpErrorResponse({ status: 403, error: { codigo: 'SIN_PERMISO', mensaje: 'Sin permiso' } }));
      cerrarPanelCon({ tipo: 'error', error: prohibido });
      await abrir();
      await pulsar('prorrogar');
      expect(TestBed.inject(Router).url).toBe('/403');
    });
  });

  describe('cancelación (spec 68b)', () => {
    const botonCancelacion = () => elemento().querySelector('[data-accion="ejecutar-cancelacion"]') as HTMLButtonElement | null;

    beforeEach(() => cliente.consultar.mockResolvedValue(aSolicitudArcoDetalle(cancelacionDePrueba())));

    it('una CANCELACION procedente sin ejecutar ofrece «Ejecutar cancelación» con estilo destructivo', async () => {
      await abrir();
      expect(accionesVisibles()).toEqual(['ejecutar-cancelacion', 'prorrogar']);
      expect([botonCancelacion()?.textContent?.trim(), botonCancelacion()?.classList.contains('vit-destructivo')]).toEqual(['Ejecutar cancelación', true]);
    });

    it('sin plat.arco.cancelar el botón no se ve', async () => {
      sesion.conPermisos(PERMISOS_ARCO_UI.atender);
      await abrir();
      expect(botonCancelacion()).toBeNull();
    });

    it('sin MFA vigente no abre la confirmación', async () => {
      accionSensible.exigirMfa.mockResolvedValue(false);
      await abrir();
      await pulsar('ejecutar-cancelacion');
      expect(avisos.confirmarDestructiva).not.toHaveBeenCalled();
      expect(cliente.ejecutarCancelacion).not.toHaveBeenCalled();
    });

    it('cancelar la confirmación no envía nada', async () => {
      avisos.confirmarDestructiva.mockResolvedValue({ confirmado: false });
      await abrir();
      await pulsar('ejecutar-cancelacion');
      expect(cliente.ejecutarCancelacion).not.toHaveBeenCalled();
    });

    it('confirma qué pasa en cada sistema, envía la versión y, sin errores, avisa que ya se puede responder', async () => {
      cliente.ejecutarCancelacion.mockResolvedValue(aSolicitudArcoDetalle(cancelacionCompletaDePrueba()));
      await abrir();

      await pulsar('ejecutar-cancelacion');

      expect(avisos.confirmarDestructiva).toHaveBeenCalledWith({
        titulo: 'Ejecutar la cancelación de ARCO-2026-00007',
        texto:
          'Personas y notificaciones: se anonimizan los datos del titular. Facturación: los comprobantes se conservan por obligación legal. No se puede deshacer.',
        textoConfirmar: 'Ejecutar cancelación',
      });
      expect(cliente.ejecutarCancelacion).toHaveBeenCalledWith(ID_SOLICITUD, 1);
      expect(avisos.toast).toHaveBeenCalledWith('exito', 'Cancelación ejecutada; ya puedes responder al titular');
      expect(accionesVisibles()).toEqual(['responder', 'prorrogar']);
    });

    it('con un sistema en ERROR avisa cuántos fallaron y el botón pasa a «Reintentar cancelación»', async () => {
      cliente.ejecutarCancelacion.mockResolvedValue(aSolicitudArcoDetalle(cancelacionConErrorDePrueba()));
      await abrir();

      await pulsar('ejecutar-cancelacion');

      expect(avisos.advertencia).toHaveBeenCalledWith('1 sistema con error. Reintenta la cancelación');
      expect(botonCancelacion()?.textContent?.trim()).toBe('Reintentar cancelación');

      await pulsar('ejecutar-cancelacion');

      expect(avisos.confirmarDestructiva).toHaveBeenLastCalledWith(
        expect.objectContaining({ titulo: 'Reintentar la cancelación de ARCO-2026-00007', texto: expect.stringContaining('Solo se vuelven a correr los sistemas con error.') }),
      );
      expect(cliente.ejecutarCancelacion).toHaveBeenLastCalledWith(ID_SOLICITUD, 2);
    });

    it('mientras corre el botón queda deshabilitado y no admite un segundo envío', async () => {
      let terminar: (detalle: ReturnType<typeof solicitudDetalle>) => void = () => undefined;
      cliente.ejecutarCancelacion.mockReturnValue(new Promise((resolver) => (terminar = resolver)));
      await abrir();

      await pulsar('ejecutar-cancelacion');
      expect([botonCancelacion()?.disabled, botonCancelacion()?.textContent?.trim()]).toEqual([true, 'Ejecutando…']);
      await pulsar('ejecutar-cancelacion');
      expect(cliente.ejecutarCancelacion).toHaveBeenCalledTimes(1);

      terminar(aSolicitudArcoDetalle(cancelacionCompletaDePrueba()));
      await estable();
    });

    it('un 409 avisa que la solicitud cambió y recarga', async () => {
      cliente.ejecutarCancelacion.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { codigo: 'TRANSICION_ARCO_INVALIDA', mensaje: 'Cambió' } }));
      await abrir();
      await pulsar('ejecutar-cancelacion');
      expect(avisos.advertencia).toHaveBeenCalledWith('La solicitud cambió. Se cargó la versión actual.');
      expect(cliente.consultar).toHaveBeenCalledTimes(2);
    });

    it('la sección «Cancelación» se abre en una cancelación sin ejecutar y dice «Sin ejecutar»', async () => {
      await abrir();
      expect(['cancelacion', 'decision'].map(expandida)).toEqual(['true', 'false']);
      expect(texto('[data-seccion="cancelacion"] [data-prueba="sin-ejecutar"]')).toBe('Sin ejecutar');
    });

    it('al confirmar, la tabla muestra el resultado de cada sistema', async () => {
      cliente.ejecutarCancelacion.mockResolvedValue(aSolicitudArcoDetalle(cancelacionCompletaDePrueba()));
      await abrir();
      await pulsar('ejecutar-cancelacion');
      expect(elemento().querySelectorAll('[data-seccion="cancelacion"] tbody tr')).toHaveLength(3);
      expect(texto('[data-seccion="cancelacion"] tbody tr')).toContain('Personas');
    });

    it('con un sistema en ERROR la sección se abre; completa se contrae y resume cuándo se ejecutó', async () => {
      cliente.consultar.mockResolvedValue(aSolicitudArcoDetalle(cancelacionConErrorDePrueba()));
      await abrir();
      expect(expandida('cancelacion')).toBe('true');

      TestBed.resetTestingModule();
      cliente.consultar.mockResolvedValue(aSolicitudArcoDetalle(cancelacionCompletaDePrueba()));
      await abrir();
      expect(['cancelacion', 'decision'].map(expandida)).toEqual(['false', 'true']);
      expect(texto('[data-seccion="cancelacion"] > section > .cabecera')).toContain('Ejecutada el');
    });

    it('ni una RECTIFICACION ni una cancelación IMPROCEDENTE muestran la sección ni el botón', async () => {
      for (const cambios of [{ derecho: 'RECTIFICACION' }, { estado: 'IMPROCEDENTE', decision: 'IMPROCEDENTE' }] as const) {
        cliente.consultar.mockResolvedValue(aSolicitudArcoDetalle(cancelacionDePrueba(cambios)));
        TestBed.resetTestingModule();
        await abrir();
        expect([elemento().querySelector('[data-seccion="cancelacion"]'), botonCancelacion()]).toEqual([null, null]);
      }
    });

    it('un 403 va a la página de sin permiso', async () => {
      cliente.ejecutarCancelacion.mockRejectedValueOnce(new HttpErrorResponse({ status: 403, error: { codigo: 'SIN_PERMISO', mensaje: 'Sin permiso' } }));
      await abrir();
      await pulsar('ejecutar-cancelacion');
      expect(TestBed.inject(Router).url).toBe('/403');
    });
  });
});
