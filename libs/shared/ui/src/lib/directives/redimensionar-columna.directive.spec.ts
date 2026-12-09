import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { arrastrarAsa, eventoDePuntero, prepararAsaDeColumna, presionarTecla } from '../../testing/asa-de-columna';
import { RedimensionarColumnaDirective } from './redimensionar-columna.directive';

const ANCHO_VISIBLE = 150;
const ANCHO_DEL_CONTENIDO = 312.2;

@Component({
  imports: [RedimensionarColumnaDirective],
  template: `
    <table>
      <thead>
        <tr>
          <th (click)="eventosEnEncabezado.push('click')" (keydown)="eventosEnEncabezado.push($event.key)">
            Nombre
            <span vitRedimensionarColumna tituloColumna="Nombre" [ancho]="ancho()" (anchoCambiado)="elegir($event)"></span>
          </th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="max-width: 100px">Factura electrónica</td>
          <td>Vigente</td>
        </tr>
      </tbody>
    </table>
  `,
})
class EncabezadoDePrueba {
  readonly ancho = signal<number | null>(null);
  readonly anchosEmitidos: number[] = [];
  readonly eventosEnEncabezado: string[] = [];

  elegir(ancho: number): void {
    this.anchosEmitidos.push(ancho);
    this.ancho.set(ancho);
  }
}

describe('RedimensionarColumnaDirective (vitRedimensionarColumna)', () => {
  let fixture: ComponentFixture<EncabezadoDePrueba>;
  let anfitrion: EncabezadoDePrueba;
  let asa: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(EncabezadoDePrueba);
    anfitrion = fixture.componentInstance;
    await fixture.whenStable();
    asa = prepararAsaDeColumna(fixture.nativeElement.querySelector('th'), { visible: ANCHO_VISIBLE, contenido: ANCHO_DEL_CONTENIDO });
  });

  it('es un separador vertical enfocable con nombre en español', () => {
    expect(asa.getAttribute('role')).toBe('separator');
    expect(asa.getAttribute('aria-orientation')).toBe('vertical');
    expect(asa.getAttribute('tabindex')).toBe('0');
    expect(asa.getAttribute('aria-label')).toBe('Ancho de la columna Nombre');
    expect(asa.getAttribute('aria-valuemin')).toBe('64');
  });

  it('anuncia el ancho medido al recibir el foco y después el elegido', async () => {
    expect(asa.hasAttribute('aria-valuenow')).toBe(false);

    asa.dispatchEvent(new FocusEvent('focus'));
    await fixture.whenStable();
    expect(asa.getAttribute('aria-valuenow')).toBe('150');
    expect(asa.getAttribute('aria-valuetext')).toBe('150 píxeles');

    anfitrion.ancho.set(240);
    await fixture.whenStable();
    expect(asa.getAttribute('aria-valuenow')).toBe('240');
  });

  it('arrastrar suma el desplazamiento al ancho medido, captura el puntero y el clic no llega al encabezado', async () => {
    asa.dispatchEvent(eventoDePuntero('pointerdown', 100));
    await fixture.whenStable();
    expect(asa.setPointerCapture).toHaveBeenCalledWith(1);
    expect(asa.classList).toContain('vit-asa-activa');

    asa.dispatchEvent(eventoDePuntero('pointermove', 160));
    asa.dispatchEvent(eventoDePuntero('pointerup', 160));
    asa.click();
    asa.dispatchEvent(eventoDePuntero('pointermove', 400));
    await fixture.whenStable();

    expect(anfitrion.anchosEmitidos).toEqual([210]);
    expect(asa.classList).not.toContain('vit-asa-activa');
    expect(anfitrion.eventosEnEncabezado).toEqual([]);
  });

  it('presionar no empieza a seleccionar texto', () => {
    const presion = eventoDePuntero('pointerdown', 100);
    asa.dispatchEvent(presion);
    expect(presion.defaultPrevented).toBe(true);
  });

  it('no deja la columna por debajo de 64 px', () => {
    arrastrarAsa(asa, 100, -500);
    expect(anfitrion.anchosEmitidos).toEqual([64]);
  });

  it('solo arrastra con el botón principal', () => {
    asa.dispatchEvent(eventoDePuntero('pointerdown', 100, { button: 2 }));
    asa.dispatchEvent(eventoDePuntero('pointermove', 300));
    expect(anfitrion.anchosEmitidos).toEqual([]);
  });

  it('doble clic ajusta al contenido más ancho y deja la tabla y las celdas como estaban', () => {
    const tabla: HTMLTableElement = fixture.nativeElement.querySelector('table');
    const celda: HTMLElement = fixture.nativeElement.querySelector('td');

    asa.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    expect(anfitrion.anchosEmitidos).toEqual([313]);
    expect(tabla.style.width).toBe('');
    expect(celda.style.maxWidth).toBe('100px');
  });

  it('las flechas cambian de a 16 px y Enter autoajusta, sin llegar al encabezado', () => {
    const teclas = ['ArrowRight', 'ArrowLeft', 'Enter', ' '].map((tecla) => presionarTecla(asa, tecla));

    expect(anfitrion.anchosEmitidos).toEqual([166, 134, 313]);
    expect(teclas.every((tecla) => tecla.defaultPrevented)).toBe(true);
    expect(anfitrion.eventosEnEncabezado).toEqual([]);
  });

  it('las demás teclas siguen su camino', () => {
    const tabulador = presionarTecla(asa, 'Tab');

    expect(tabulador.defaultPrevented).toBe(false);
    expect(anfitrion.eventosEnEncabezado).toEqual(['Tab']);
    expect(anfitrion.anchosEmitidos).toEqual([]);
  });
});
