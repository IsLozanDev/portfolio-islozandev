import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { DobleIncidentesCliente, incidenteDetalle } from '../../../testing/doble-incidentes';
import { aErrorIncidente } from '../../models/error-incidente';
import { IncidentesCliente } from '../../services/incidentes.cliente';
import { IncidenteDetallePage } from './incidente-detalle.page';

const RUTA_DETALLE = '/consola/incidentes/i-1';

@Component({ template: '' })
class Destino {}

describe('IncidenteDetallePage', () => {
  let harness: RouterTestingHarness;
  let cliente: DobleIncidentesCliente;

  const elemento = () => harness.routeNativeElement as HTMLElement;
  const acciones = () => [...elemento().querySelectorAll('[data-barra="acciones"] button')].map((boton) => boton.getAttribute('data-accion'));
  const expandida = (seccion: string) => elemento().querySelector(`[data-seccion="${seccion}"] [aria-expanded]`)?.getAttribute('aria-expanded') === 'true';

  async function abrir(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'consola/incidentes/:id', component: IncidenteDetallePage },
          { path: '403', component: Destino },
        ]),
        { provide: IncidentesCliente, useValue: cliente },
        { provide: CONFIG_AUTH, useValue: { apiUrl: 'https://api.test/v1', rutas: { prohibido: '/403' } } },
      ],
    });
    harness = await RouterTestingHarness.create(RUTA_DETALLE);
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
  }

  beforeEach(() => {
    cliente = new DobleIncidentesCliente();
  });

  it('un BORRADOR de integridad avisa, abre «Datos del incidente» y ofrece confirmar, descartar e informe', async () => {
    cliente.consultar.mockResolvedValue(incidenteDetalle({ estado: 'BORRADOR', origen: 'INTEGRIDAD', venceEn: null, fechaConocimiento: null }));

    await abrir();

    expect(cliente.consultar).toHaveBeenCalledWith('i-1');
    expect(elemento().querySelector('[data-franja="integridad"]')?.textContent).toContain('Creado por la verificación de integridad');
    expect(elemento().querySelector('[data-chip="plazo"]')?.textContent?.trim()).toBe('Sin plazo');
    expect(acciones()).toEqual(['confirmar', 'descartar', 'informe']);
    expect(['datos', 'tenants', 'medidas', 'notificacion', 'alertas'].map(expandida)).toEqual([true, false, false, false, false]);
  });

  it('un ABIERTO abre «Medidas», muestra razón social y RUC y ofrece notificar, medidas e informe', async () => {
    cliente.consultar.mockResolvedValue(incidenteDetalle());

    await abrir();

    expect(elemento().querySelector('[data-franja="integridad"]')).toBeNull();
    expect(acciones()).toEqual(['notificar', 'medidas', 'informe']);
    expect(expandida('medidas')).toBe(true);
    expect(elemento().querySelector('[data-tenant]')?.textContent).toContain('Sabores del Perú S.A.C.');
    expect(elemento().querySelector('[data-tenant]')?.textContent).toContain('20123456789');
  });

  it('un CERRADO solo ofrece el informe y un DESCARTADO, nada', async () => {
    cliente.consultar.mockResolvedValueOnce(incidenteDetalle({ estado: 'CERRADO' }));
    await abrir();
    expect(acciones()).toEqual(['informe']);

    cliente.consultar.mockResolvedValueOnce(incidenteDetalle({ id: 'i-2', estado: 'DESCARTADO', motivoDescarte: 'Sin datos personales' }));
    await harness.navigateByUrl('/consola/incidentes/i-2');
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    expect(acciones()).toEqual([]);
    expect(elemento().textContent).toContain('Sin datos personales');
  });

  it('un 403 lleva a la página de sin permiso y un 404 muestra el mensaje', async () => {
    cliente.consultar.mockRejectedValueOnce(aErrorIncidente(new HttpErrorResponse({ status: 403, error: { codigo: 'OPERADOR_REQUERIDO', mensaje: 'Solo el operador' } })));
    await abrir();
    expect(TestBed.inject(Router).url).toBe('/403');

    cliente.consultar.mockRejectedValueOnce(aErrorIncidente(new HttpErrorResponse({ status: 404, error: { codigo: 'INCIDENTE_NO_ENCONTRADO', mensaje: 'No existe el incidente' } })));
    await harness.navigateByUrl(RUTA_DETALLE);
    await harness.fixture.whenStable();
    harness.fixture.detectChanges();
    expect(elemento().querySelector('[data-error="carga"]')?.textContent).toContain('No existe el incidente');
  });
});
