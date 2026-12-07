import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { TotalesPorEstado } from '../../models/comprobante-monitor';
import type { EstadoComprobante } from '../../models/estado-comprobante';
import { TotalesEstadoComponent } from './totales-estado.component';

const TOTALES: TotalesPorEstado = { ACEPTADO: 1284, ACEPTADO_CON_OBSERVACIONES: 12, ENVIADO: 3, PENDIENTE_ENVIO: 8, RECHAZADO: 3, ANULADO: 5 };

@Component({
  imports: [TotalesEstadoComponent],
  template: `<vit-totales-estado [totales]="totales" [activo]="activo()" (alternar)="pulsados.push($event)" />`,
})
class Anfitrion {
  readonly totales = TOTALES;
  readonly activo = signal<EstadoComprobante | undefined>(undefined);
  readonly pulsados: (EstadoComprobante | undefined)[] = [];
}

describe('TotalesEstadoComponent', () => {
  function crear() {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    const boton = (estado: EstadoComprobante) => fixture.nativeElement.querySelector(`[data-estado="${estado}"]`) as HTMLButtonElement;
    return { fixture, boton };
  }

  it('pinta los seis contadores con su etiqueta y la cantidad con separador de miles', () => {
    const { fixture, boton } = crear();

    expect(fixture.nativeElement.querySelectorAll('button')).toHaveLength(6);
    expect(boton('ACEPTADO').textContent).toContain('Aceptado');
    expect(boton('ACEPTADO').textContent).toContain('1 284');
    expect(boton('RECHAZADO').getAttribute('aria-pressed')).toBe('false');
  });

  it('pulsar un contador lo elige; pulsar el activo lo quita', () => {
    const { fixture, boton } = crear();

    boton('RECHAZADO').click();
    fixture.componentInstance.activo.set('RECHAZADO');
    fixture.detectChanges();
    expect(boton('RECHAZADO').getAttribute('aria-pressed')).toBe('true');
    boton('RECHAZADO').click();

    expect(fixture.componentInstance.pulsados).toEqual(['RECHAZADO', undefined]);
  });
});
