import { Component, DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AvisosService } from '@vitrina/shared/ui';
import { vi } from 'vitest';
import { COMPROBANTE_ID, respuestaDetalleDePrueba } from '../../../testing/comprobante-de-prueba';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { aDetalleMonitor } from '../../models/comprobante-monitor';
import { SeccionArchivosComponent } from './seccion-archivos.component';

const URL_XML = `${API_URL}/fe/monitor/comprobantes/${COMPROBANTE_ID}/xml`;
const URL_PDF = `${API_URL}/fe/comprobantes/${COMPROBANTE_ID}/representacion?formato=A4`;
const FIRMADA = 'https://almacen.ejemplo/firmada?token=abc';

@Component({
  imports: [SeccionArchivosComponent],
  template: `<vit-seccion-archivos [detalle]="detalle" [conPdf]="true" />`,
})
class Anfitrion {
  readonly detalle = aDetalleMonitor(respuestaDetalleDePrueba());
}

describe('SeccionArchivosComponent', () => {
  let pestana: { opener: unknown; location: { href: string }; close: ReturnType<typeof vi.fn> };
  let avisos: { error: ReturnType<typeof vi.fn> };

  function crear() {
    avisos = { error: vi.fn(async () => undefined) };
    const http = prepararHttpDePrueba([{ provide: AvisosService, useValue: avisos }]);
    pestana = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.spyOn(TestBed.inject(DOCUMENT).defaultView as Window, 'open').mockReturnValue(pestana as unknown as Window);
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    const boton = (archivo: string) => fixture.nativeElement.querySelector(`[data-archivo="${archivo}"]`) as HTMLButtonElement;
    return { fixture, http, boton };
  }

  afterEach(() => vi.restoreAllMocks());

  it('XML abre su URL firmada en una pestaña nueva', async () => {
    const { fixture, http, boton } = crear();

    boton('xml').click();
    http.expectOne(URL_XML).flush({ url: FIRMADA, expira_en: '2026-12-03T16:00:00.000Z' });
    await fixture.whenStable();

    expect(pestana.location.href).toBe(FIRMADA);
    http.verify();
  });

  it('PDF A4 pide la representación; si la API falla, cierra la pestaña y avisa con su mensaje', async () => {
    const { fixture, http, boton } = crear();

    boton('pdf').click();
    http.expectOne(URL_PDF).flush({ codigo: 'COMPROBANTE_RECHAZADO', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });
    await fixture.whenStable();

    expect(pestana.close).toHaveBeenCalledOnce();
    expect(avisos.error).toHaveBeenCalledOnce();
    http.verify();
  });
});
