import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { AccionesFormularioComponent } from './acciones-formulario.component';

@Component({
  imports: [AccionesFormularioComponent],
  template: `
    <form (submit)="enviado = enviado + 1; $event.preventDefault()">
      <vit-acciones-formulario
        [guardando]="guardando()"
        [deshabilitado]="deshabilitado()"
        [textoGuardando]="textoGuardando()"
        textoGuardar="Crear"
        (cancelar)="cancelado = cancelado + 1"
      />
    </form>
  `,
})
class FormularioDePrueba {
  readonly guardando = signal(false);
  readonly deshabilitado = signal(false);
  readonly textoGuardando = signal<string | undefined>(undefined);
  enviado = 0;
  cancelado = 0;
}

function boton(fixture: ComponentFixture<FormularioDePrueba>, tipo: 'submit' | 'button'): HTMLButtonElement {
  return fixture.nativeElement.querySelector(`button[type="${tipo}"]`);
}

describe('AccionesFormularioComponent', () => {
  let fixture: ComponentFixture<FormularioDePrueba>;

  beforeEach(async () => {
    fixture = TestBed.createComponent(FormularioDePrueba);
    await fixture.whenStable();
  });

  it('«Guardar» envía el formulario y «Cancelar» emite cancelar sin enviarlo', () => {
    expect(boton(fixture, 'submit').textContent?.trim()).toBe('Crear');

    boton(fixture, 'submit').click();
    boton(fixture, 'button').click();

    expect(fixture.componentInstance.enviado).toBe(1);
    expect(fixture.componentInstance.cancelado).toBe(1);
  });

  it('con guardando deshabilita «Guardar» y muestra el indicador', async () => {
    fixture.componentInstance.guardando.set(true);
    await fixture.whenStable();

    const guardar = boton(fixture, 'submit');
    expect(guardar.disabled).toBe(true);
    expect(guardar.getAttribute('aria-busy')).toBe('true');
    expect(guardar.querySelector('mat-progress-spinner')?.getAttribute('aria-label')).toBe('Guardando');
    expect(guardar.textContent?.trim()).toBe('');
  });

  it('con textoGuardando, muestra el texto junto al indicador mientras guarda', async () => {
    fixture.componentInstance.textoGuardando.set('Descargando…');
    fixture.componentInstance.guardando.set(true);
    await fixture.whenStable();

    const guardar = boton(fixture, 'submit');
    expect(guardar.disabled).toBe(true);
    expect(guardar.textContent?.trim()).toBe('Descargando…');
    expect(guardar.querySelector('mat-progress-spinner')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('con deshabilitado deshabilita «Guardar» sin el indicador de guardando', async () => {
    fixture.componentInstance.deshabilitado.set(true);
    await fixture.whenStable();

    const guardar = boton(fixture, 'submit');
    expect(guardar.disabled).toBe(true);
    expect(guardar.getAttribute('aria-busy')).toBe('false');
    expect(guardar.textContent?.trim()).toBe('Crear');
  });
});
