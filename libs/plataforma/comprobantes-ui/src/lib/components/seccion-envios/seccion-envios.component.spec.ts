import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { respuestaDetalleDePrueba } from '../../../testing/comprobante-de-prueba';
import { aDetalleMonitor } from '../../models/comprobante-monitor';
import { MENSAJES_DETALLE_MONITOR } from '../../models/mensajes-monitor';
import { SeccionEnviosComponent } from './seccion-envios.component';

@Component({
  imports: [SeccionEnviosComponent],
  template: `<vit-seccion-envios [detalle]="detalle" />`,
})
class Anfitrion {
  detalle = aDetalleMonitor(respuestaDetalleDePrueba());
}

describe('SeccionEnviosComponent', () => {
  function crear(cambios: Parameters<typeof respuestaDetalleDePrueba>[0] = {}) {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.detalle = aDetalleMonitor(respuestaDetalleDePrueba(cambios));
    fixture.detectChanges();
    const elemento = fixture.nativeElement as HTMLElement;
    const filas = [...elemento.querySelectorAll('tr[mat-row]')].map((fila) => fila.textContent?.replace(/\s+/g, ' ').trim() ?? '');
    return { elemento, filas };
  }

  it('lista los intentos del más reciente al más antiguo con resultado, descripción y duración', () => {
    const { filas } = crear();

    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('HTTP 503');
    expect(filas[0]).toContain('0,9 s');
    expect(filas[1]).toContain('Tiempo de espera agotado');
    expect(filas[1]).toContain('30,0 s');
  });

  it('muestra el próximo intento y el plazo de envío; sin ellos, no', () => {
    expect(crear().elemento.querySelector('[data-prueba="proximo-intento"]')?.textContent).toContain('03/12/26, 10:45');

    const { elemento } = crear({ proximo_intento_en: null, vence_envio_en: null, intentos_envio: [] });
    expect(elemento.querySelector('[data-prueba="proximo-intento"]')).toBeNull();
    expect(elemento.textContent).toContain(MENSAJES_DETALLE_MONITOR.sinIntentos);
  });
});
