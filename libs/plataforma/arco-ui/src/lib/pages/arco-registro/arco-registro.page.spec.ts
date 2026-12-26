import { HttpErrorResponse } from '@angular/common/http';
import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ArchivoCargaComponent, type ArchivoDisponible } from '@vitrina/plataforma/archivos-ui';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { vi } from 'vitest';
import { DobleArcoCliente, solicitudListada } from '../../../testing/doble-arco';
import { ID_DOCUMENTO } from '../../../testing/solicitudes-de-prueba';
import { ArcoCliente } from '../../services/arco.cliente';
import type { GrupoRegistroArco } from '../../utils/formulario-registro';
import { ArcoRegistroPage } from './arco-registro.page';

const ID_GENERADO = '11111111-2222-4333-8444-555555555555';

@Component({ selector: 'vit-destino-arco', template: '' })
class Destino {}

/** La zona real sube a Storage y sigue el análisis por SSE: aquí solo importa qué recibe y qué avisa. */
@Component({ selector: 'vit-archivo-carga', template: '' })
class ArchivoCargaDoble {
  readonly categoria = input('');
  readonly entidadTipo = input('');
  readonly entidadId = input('');
  readonly etiqueta = input<string | undefined>(undefined);
  readonly disponible = output<ArchivoDisponible>();
  readonly rechazado = output<unknown>();
}

describe('ArcoRegistroPage (spec 67)', () => {
  let harness: RouterTestingHarness;
  let cliente: DobleArcoCliente;
  let avisos: { exito: ReturnType<typeof vi.fn> };

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const pagina = () => harness.routeDebugElement?.componentInstance as ArcoRegistroPage;
  const grupo = () => (pagina() as unknown as { grupo: GrupoRegistroArco }).grupo;
  const zona = () => harness.fixture.debugElement.query(By.directive(ArchivoCargaDoble)).componentInstance as ArchivoCargaDoble;
  const botonRegistrar = () => elemento().querySelector('button[type="submit"]') as HTMLButtonElement;

  async function estable(): Promise<void> {
    await Promise.resolve();
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
  }

  async function abrir(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/arco/nueva', component: ArcoRegistroPage },
          { path: '**', component: Destino },
        ]),
        { provide: ArcoCliente, useValue: cliente },
        { provide: AvisosService, useValue: avisos },
        { provide: CONFIG_AUTH, useValue: { apiUrl: 'https://api.test/v1', rutas: { prohibido: '/403' } } },
      ],
    });
    TestBed.overrideComponent(ArcoRegistroPage, { remove: { imports: [ArchivoCargaComponent] }, add: { imports: [ArchivoCargaDoble] } });
    harness = await RouterTestingHarness.create('/admin/arco/nueva');
    await estable();
  }

  function completar(cambios: Record<string, unknown> = {}): void {
    grupo().patchValue({
      derecho: 'ACCESO',
      descripcion: 'Quiero saber qué datos míos guardan',
      titular: { numeroDocumento: '45678912', nombre: 'Juana Quispe' },
      ...cambios,
    });
    grupo().markAsDirty();
  }

  async function subirDocumento(): Promise<void> {
    zona().disponible.emit({ archivoId: ID_DOCUMENTO, numero: 1 });
    await estable();
  }

  async function enviar(): Promise<void> {
    (elemento().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await estable();
    await estable();
  }

  beforeEach(() => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(ID_GENERADO);
    cliente = new DobleArcoCliente();
    avisos = { exito: vi.fn(async () => undefined) };
  });

  afterEach(() => vi.restoreAllMocks());

  it('genera el id al abrir y con él sube el documento de identidad a la entidad aud.solicitud_arco', async () => {
    await abrir();
    expect([zona().categoria(), zona().entidadTipo(), zona().entidadId()]).toEqual(['DOCUMENTO_IDENTIDAD', 'aud.solicitud_arco', ID_GENERADO]);
  });

  it('«Registrar» queda deshabilitado hasta que el documento está DISPONIBLE', async () => {
    await abrir();
    completar();
    await estable();
    expect(botonRegistrar().disabled).toBe(true);

    await subirDocumento();
    expect(botonRegistrar().disabled).toBe(false);
  });

  it('registra con el id generado, avisa número y vencimiento y abre el detalle', async () => {
    cliente.registrar.mockResolvedValue({ ...solicitudListada(), id: ID_GENERADO });
    await abrir();
    completar();
    await subirDocumento();
    const registro = pagina();

    await enviar();

    expect(cliente.registrar).toHaveBeenCalledWith(expect.objectContaining({ id: ID_GENERADO, derecho: 'ACCESO', canal: 'PRESENCIAL', documentoArchivoId: ID_DOCUMENTO }));
    expect(avisos.exito).toHaveBeenCalledWith('Solicitud ARCO-2026-00001 registrada', 'Vence el 04/11/2026.');
    expect(TestBed.inject(Router).url).toBe(`/admin/arco/${ID_GENERADO}`);
    expect(registro.tieneCambiosSinGuardar()).toBe(false);
  });

  it('en canal CORREO sin correo no envía y el campo lo exige', async () => {
    await abrir();
    completar({ canal: 'CORREO' });
    await subirDocumento();

    await enviar();

    expect(cliente.registrar).not.toHaveBeenCalled();
    expect(elemento().querySelector('[data-error="correo"]')?.textContent?.trim()).toBe('En canal correo, el correo del titular es obligatorio.');
  });

  it('un 422 de fecha futura marca el campo; un 409 por el mismo id con otros datos se muestra arriba y deja corregir', async () => {
    await abrir();
    completar();
    await subirDocumento();

    cliente.registrar.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 422, error: { codigo: 'RECEPCION_FUTURA', mensaje: 'La fecha de recepción de la solicitud no puede ser futura' } }),
    );
    await enviar();
    expect(elemento().querySelector('[data-error="recibidaEn"]')?.textContent?.trim()).toBe('La fecha de recepción de la solicitud no puede ser futura');

    cliente.registrar.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { codigo: 'SOLICITUD_ARCO_DISTINTA', mensaje: 'Ya existe una solicitud ARCO con ese id y otros datos' } }),
    );
    grupo().controls.recibidaEn.updateValueAndValidity();
    await enviar();
    expect(elemento().querySelector('[data-error="api"]')?.textContent?.trim()).toBe('Ya existe una solicitud ARCO con ese id y otros datos');
    expect(TestBed.inject(Router).url).toBe('/admin/arco/nueva');
    expect(botonRegistrar().disabled).toBe(false);
  });

  it('con cambios pide confirmar al salir; sin cambios, no', async () => {
    await abrir();
    expect(pagina().tieneCambiosSinGuardar()).toBe(false);
    completar();
    expect(pagina().tieneCambiosSinGuardar()).toBe(true);
  });
});
