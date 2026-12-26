import { HttpErrorResponse } from '@angular/common/http';
import type { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatInputHarness } from '@angular/material/input/testing';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { DobleArcoCliente, solicitudDetalle } from '../../../testing/doble-arco';
import { ID_SOLICITUD } from '../../../testing/solicitudes-de-prueba';
import type { DatosPanelArco } from '../../models/resultado-panel-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { PanelProrrogarArcoComponent } from './panel-prorrogar-arco.component';

const JUSTIFICACION = 'Hay que revisar los archivos físicos de la sede';

describe('PanelProrrogarArcoComponent (spec 67)', () => {
  let fixture: ComponentFixture<PanelProrrogarArcoComponent>;
  let cargador: HarnessLoader;
  let cerrar: ReturnType<typeof vi.fn>;
  let cliente: DobleArcoCliente;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = (selector: string) => elemento().querySelector(selector)?.textContent?.trim();

  async function abrir(): Promise<void> {
    cerrar = vi.fn();
    cliente = new DobleArcoCliente();
    const datos: DatosPanelArco = { solicitud: solicitudDetalle({ estado: 'EN_ATENCION', version: 2 }) };
    TestBed.configureTestingModule({
      imports: [PanelProrrogarArcoComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: ArcoCliente, useValue: cliente },
      ],
    });
    fixture = TestBed.createComponent(PanelProrrogarArcoComponent);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  }

  async function escribir(valor: string): Promise<void> {
    await (await cargador.getHarness(MatInputHarness.with({ selector: '[data-campo="justificacion"]' }))).setValue(valor);
    await fixture.whenStable();
  }

  async function enviar(): Promise<void> {
    (elemento().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    await fixture.whenStable();
  }

  it('exige una justificación de al menos 20 caracteres', async () => {
    await abrir();
    await escribir('porque sí');
    await enviar();
    expect(cliente.prorrogar).not.toHaveBeenCalled();
    expect(texto('[data-error="justificacion"]')).toBe('Ingrese al menos 20 caracteres.');
  });

  it('prorroga con la versión y cierra con la solicitud que trae el vencimiento nuevo', async () => {
    const prorrogada = solicitudDetalle({ prorrogada: true, vence_en: '2026-12-03', version: 3 });
    await abrir();
    cliente.prorrogar.mockResolvedValue(prorrogada);
    await escribir(JUSTIFICACION);
    await enviar();

    expect(cliente.prorrogar).toHaveBeenCalledWith(ID_SOLICITUD, JUSTIFICACION, 2);
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'hecho', solicitud: prorrogada });
  });

  it('un 422 marca la justificación; otro error se muestra en el panel sin cerrarlo', async () => {
    await abrir();
    await escribir(JUSTIFICACION);
    cliente.prorrogar.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 422, error: { codigo: 'JUSTIFICACION_PRORROGA_INVALIDA', mensaje: 'La justificación no es válida' } }),
    );
    await enviar();
    expect(texto('[data-error="justificacion"]')).toBe('La justificación no es válida');

    await escribir(`${JUSTIFICACION}.`);
    cliente.prorrogar.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { codigo: 'PRORROGA_REPETIDA', mensaje: 'La solicitud ya fue prorrogada' } }));
    await enviar();
    expect(texto('[data-error="api"]')).toContain('La solicitud ya fue prorrogada');
    expect(cerrar).not.toHaveBeenCalled();
  });
});
