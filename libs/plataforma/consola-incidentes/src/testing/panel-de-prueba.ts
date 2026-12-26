import { HttpErrorResponse } from '@angular/common/http';
import type { Type } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AvisosService } from '@vitrina/shared/ui';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { aErrorIncidente, type ErrorIncidente } from '../lib/models/error-incidente';
import { IncidentesCliente } from '../lib/services/incidentes.cliente';
import { TenantsIncidenteCliente } from '../lib/services/tenants-incidente.cliente';
import { DobleIncidentesCliente } from './doble-incidentes';

export interface PanelDePrueba<Componente> {
  fixture: ComponentFixture<Componente>;
  cliente: DobleIncidentesCliente;
  cerrar: ReturnType<typeof vi.fn>;
  avisos: { confirmar: ReturnType<typeof vi.fn> };
  tenants: { buscar: ReturnType<typeof vi.fn> };
  elemento: () => HTMLElement;
  /** Escribe en un `input` o `textarea` por su `data-campo` y avisa al formulario. */
  escribir: (campo: string, valor: string) => void;
  enviar: () => Promise<void>;
}

/** Monta un panel lateral con dobles del diálogo, el cliente de incidentes, el de tenants y los avisos. */
export async function montarPanel<Componente>(componente: Type<Componente>, datos: unknown = undefined): Promise<PanelDePrueba<Componente>> {
  const cliente = new DobleIncidentesCliente();
  const cerrar = vi.fn();
  const avisos = { confirmar: vi.fn(async () => true) };
  const tenants = { buscar: vi.fn(async () => []) };
  TestBed.configureTestingModule({
    imports: [componente],
    providers: [
      { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
      { provide: MAT_DIALOG_DATA, useValue: datos },
      { provide: IncidentesCliente, useValue: cliente },
      { provide: TenantsIncidenteCliente, useValue: tenants },
      { provide: AvisosService, useValue: avisos },
    ],
  });
  const fixture = TestBed.createComponent(componente);
  fixture.detectChanges();
  await fixture.whenStable();
  const elemento = () => fixture.nativeElement as HTMLElement;
  return {
    fixture,
    cliente,
    cerrar,
    avisos,
    tenants,
    elemento,
    escribir: (campo, valor) => {
      const entrada = elemento().querySelector(`[data-campo="${campo}"]`) as HTMLInputElement | HTMLTextAreaElement;
      entrada.value = valor;
      entrada.dispatchEvent(new Event('input'));
      entrada.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
    },
    enviar: async () => {
      (elemento().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      fixture.detectChanges();
    },
  };
}

/** El error que daría la API para un estado y un código. */
export function errorDeApi(estado: number, codigo: string, mensaje: string): ErrorIncidente {
  return aErrorIncidente(new HttpErrorResponse({ status: estado, error: { codigo, mensaje } }));
}
