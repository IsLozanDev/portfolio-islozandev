import { HttpErrorResponse } from '@angular/common/http';
import type { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { AvisosService } from '@vitrina/shared/ui';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { DobleArcoCliente, solicitudDetalle } from '../../../testing/doble-arco';
import { aporteDePrueba, ID_SOLICITUD } from '../../../testing/solicitudes-de-prueba';
import type { DatosPanelArco } from '../../models/resultado-panel-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { PanelDecidirArcoComponent } from './panel-decidir-arco.component';

const FUNDAMENTO = 'Los aportes muestran los datos que guardamos del titular';

describe('PanelDecidirArcoComponent (spec 67)', () => {
  let fixture: ComponentFixture<PanelDecidirArcoComponent>;
  let cargador: HarnessLoader;
  let cerrar: ReturnType<typeof vi.fn>;
  let cliente: DobleArcoCliente;
  let avisos: { confirmar: ReturnType<typeof vi.fn> };

  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = (selector: string) => elemento().querySelector(selector)?.textContent?.trim();

  async function abrir(aportes = [aporteDePrueba()]): Promise<void> {
    cerrar = vi.fn();
    cliente = new DobleArcoCliente();
    avisos = { confirmar: vi.fn(async () => true) };
    const datos: DatosPanelArco = { solicitud: solicitudDetalle({ estado: 'EN_ATENCION', version: 4, aportes }) };
    TestBed.configureTestingModule({
      imports: [PanelDecidirArcoComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: ArcoCliente, useValue: cliente },
        { provide: AvisosService, useValue: avisos },
      ],
    });
    fixture = TestBed.createComponent(PanelDecidirArcoComponent);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  }

  async function opciones(): Promise<string[]> {
    const select = await cargador.getHarness(MatSelectHarness);
    await select.open();
    const textos = await Promise.all((await select.getOptions()).map((opcion) => opcion.getText()));
    await select.close();
    return textos;
  }

  async function completar(decision: string, fundamento = FUNDAMENTO): Promise<void> {
    const select = await cargador.getHarness(MatSelectHarness);
    await select.open();
    await select.clickOptions({ text: decision });
    await (await cargador.getHarness(MatInputHarness.with({ selector: '[data-campo="fundamento"]' }))).setValue(fundamento);
    await fixture.whenStable();
  }

  async function enviar(): Promise<void> {
    (elemento().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    await fixture.whenStable();
  }

  it('ofrece las tres decisiones; con un aporte en ERROR no ofrece «Procede» y lo explica', async () => {
    await abrir();
    expect(await opciones()).toEqual(['Procede', 'Procede en parte', 'Improcedente']);
    TestBed.resetTestingModule();

    await abrir([aporteDePrueba(), aporteDePrueba({ aportante: 'AUD', estado: 'ERROR', datos: null })]);
    expect(await opciones()).toEqual(['Procede en parte', 'Improcedente']);
    expect(elemento().querySelector('[data-aviso="aporte-error"]')).not.toBeNull();
  });

  it('exige fundamento de 20 a 2000 caracteres', async () => {
    await abrir();
    await completar('Procede', 'muy corto');
    await enviar();

    expect(cliente.decidir).not.toHaveBeenCalled();
    expect(texto('[data-error="fundamento"]')).toBe('Ingrese al menos 20 caracteres.');
  });

  it('pide confirmación y, si se confirma, decide con la versión y cierra con la solicitud nueva', async () => {
    const decidida = solicitudDetalle({ estado: 'EN_ATENCION', decision: 'PROCEDE', version: 5 });
    await abrir();
    cliente.decidir.mockResolvedValue(decidida);
    await completar('Procede');
    await enviar();

    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: '¿Decidir «Procede»?', texto: 'La decisión no se puede cambiar después.' }));
    expect(cliente.decidir).toHaveBeenCalledWith(ID_SOLICITUD, { decision: 'PROCEDE', fundamento: FUNDAMENTO, version: 4 });
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'hecho', solicitud: decidida });
  });

  it('IMPROCEDENTE avisa que responde al titular en el mismo paso; sin confirmar no envía', async () => {
    await abrir();
    avisos.confirmar.mockResolvedValue(false);
    await completar('Improcedente');
    expect(elemento().querySelector('[data-aviso="improcedente"]')).not.toBeNull();

    await enviar();

    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ texto: expect.stringContaining('se responde al titular') }));
    expect(cliente.decidir).not.toHaveBeenCalled();
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('un 422 marca el fundamento; un 409 por cambio cierra el panel para que el detalle recargue', async () => {
    await abrir();
    await completar('Procede');
    cliente.decidir.mockRejectedValueOnce(new HttpErrorResponse({ status: 422, error: { codigo: 'FUNDAMENTO_INVALIDO', mensaje: 'El fundamento no es válido' } }));
    await enviar();
    expect(texto('[data-error="fundamento"]')).toBe('El fundamento no es válido');
    expect(cerrar).not.toHaveBeenCalled();

    await (await cargador.getHarness(MatInputHarness.with({ selector: '[data-campo="fundamento"]' }))).setValue(`${FUNDAMENTO}.`);
    await fixture.whenStable();
    cliente.decidir.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { codigo: 'CONFLICTO_VERSION', mensaje: 'Cambió' } }));
    await enviar();
    expect(cerrar).toHaveBeenCalledWith({ tipo: 'error', error: expect.objectContaining({ codigo: 'CONFLICTO_VERSION' }) });
  });
});
