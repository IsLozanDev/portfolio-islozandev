import { TestBed } from '@angular/core/testing';
import { aSolicitudArcoDetalle, type EjecucionCancelacionArco } from '../../models/solicitud-arco';
import { cancelacionConErrorDePrueba } from '../../../testing/solicitudes-de-prueba';
import { formatearFechaHora } from '../../utils/formato-arco';
import { SeccionCancelacionArcoComponent } from './seccion-cancelacion-arco.component';

describe('SeccionCancelacionArcoComponent (spec 68b)', () => {
  function pintar(cancelacion: readonly EjecucionCancelacionArco[]): HTMLElement {
    const fixture = TestBed.createComponent(SeccionCancelacionArcoComponent);
    fixture.componentRef.setInput('cancelacion', cancelacion);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const celdas = (elemento: HTMLElement) =>
    [...elemento.querySelectorAll('tbody tr')].map((fila) => [...fila.querySelectorAll('td')].map((celda) => celda.textContent?.trim()));

  it('sin filas dice «Sin ejecutar»', () => {
    const elemento = pintar([]);
    expect(elemento.querySelector('[data-prueba="sin-ejecutar"]')?.textContent?.trim()).toBe('Sin ejecutar');
    expect(elemento.querySelector('vit-tabla')).toBeNull();
  });

  it('una fila por sistema: nombre legible, resultado con su tono, conteos, fecha en hora de Perú e intentos', () => {
    const { cancelacion } = aSolicitudArcoDetalle(cancelacionConErrorDePrueba());
    const elemento = pintar(cancelacion);
    const fecha = formatearFechaHora(cancelacion[0].ejecutadoEn);

    expect(celdas(elemento)).toEqual([
      ['Personas', 'Anonimizado', 'Contactos: 2 · Direcciones: 1 · Consentimientos revocados: 3', fecha, '1'],
      ['Notificaciones', 'Error', '—', '—', '2'],
      ['Facturación', 'Bloqueado por ley', 'Comprobantes: 3', fecha, '1'],
    ]);
    const clasesChip = [...elemento.querySelectorAll('tbody vit-chip-estado > span')].map((chip) => chip.className);
    expect(clasesChip.map((clases) => clases.match(/bg-[\w-]+/)?.[0])).toEqual(['bg-chip-exito', 'bg-contenedor-error', 'bg-chip-advertencia']);
  });

  it('un ejecutor sin etiqueta se muestra con su código', () => {
    const { cancelacion } = aSolicitudArcoDetalle(cancelacionConErrorDePrueba());
    const conProducto = [...cancelacion, { ...cancelacion[0], ejecutor: 'POS', resultado: 'SIN_DATOS' as const, detalle: null }];
    expect(celdas(pintar(conProducto))[3].slice(0, 2)).toEqual(['POS', 'Sin datos']);
  });
});
