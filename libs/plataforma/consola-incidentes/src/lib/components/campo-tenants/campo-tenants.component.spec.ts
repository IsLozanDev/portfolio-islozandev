import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import type { TenantElegible } from '../../models/tenant-elegible';
import { TenantsIncidenteCliente } from '../../services/tenants-incidente.cliente';
import { CampoTenantsComponent } from './campo-tenants.component';

const SABORES: TenantElegible = { id: 't-1', codigo: 'sabores', nombre: 'Sabores del Sur' };
const DELIVERY: TenantElegible = { id: 't-2', codigo: 'delivery', nombre: 'Delivery del Sur' };

@Component({ imports: [CampoTenantsComponent], template: '<vit-campo-tenants [control]="control" />' })
class AnfitrionComponent {
  readonly control = new FormControl<TenantElegible[]>([], { nonNullable: true });
}

describe('CampoTenantsComponent', () => {
  it('elegir dos tenants del autocompletado deja los dos como objetos en el control', async () => {
    vi.useFakeTimers();
    const buscar = vi.fn(async (texto: string) => (texto.startsWith('sab') ? [SABORES] : [DELIVERY]));
    TestBed.configureTestingModule({ providers: [{ provide: TenantsIncidenteCliente, useValue: { buscar } }] });
    const fixture = TestBed.createComponent(AnfitrionComponent);
    fixture.detectChanges();
    const entrada = fixture.nativeElement.querySelector('[data-campo="buscar-tenant"]') as HTMLInputElement;

    for (const texto of ['sab', 'del']) {
      entrada.focus();
      entrada.value = texto;
      entrada.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(300);
      fixture.detectChanges();
      (document.querySelector('mat-option') as HTMLElement).click();
      entrada.dispatchEvent(new FocusEvent('blur'));
      fixture.nativeElement.querySelector('mat-chip-grid').dispatchEvent(new FocusEvent('focusout'));
      fixture.detectChanges();
      expect(entrada.value).toBe('');
    }

    expect(fixture.componentInstance.control.value).toEqual([SABORES, DELIVERY]);
    expect(buscar).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
