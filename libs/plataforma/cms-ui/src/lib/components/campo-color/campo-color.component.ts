import { Component, effect, input, signal } from '@angular/core';
import { ReactiveFormsModule, type FormControl } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MENSAJES_MARCA } from '../../models/mensajes-sitio';
import { esColorValido } from '@vitrina/plataforma/cms-render';

/** `#rrggbb` tiene 7 caracteres. */
export const LONGITUD_COLOR = 7;
/** El selector nativo necesita un color válido; mientras el texto no lo es, muestra negro. */
const COLOR_SELECTOR_POR_DEFECTO = '#000000';

/**
 * Selector de color nativo y campo de texto `#rrggbb` sobre el mismo control: lo que se elige en uno se ve en el otro.
 * Lo proyectado va como ayuda bajo el campo.
 */
@Component({
  selector: 'vit-campo-color',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule],
  templateUrl: './campo-color.component.html',
})
export class CampoColorComponent {
  readonly control = input.required<FormControl<string>>();
  readonly etiqueta = input.required<string>();
  /** Etiqueta accesible del selector nativo: «Elegir el color primario». */
  readonly etiquetaSelector = input.required<string>();
  readonly campo = input.required<string>();

  protected readonly longitud = LONGITUD_COLOR;
  protected readonly mensajeInvalido = MENSAJES_MARCA.colorInvalido;
  protected readonly colorSelector = signal(COLOR_SELECTOR_POR_DEFECTO);

  constructor() {
    effect((alLimpiar) => {
      const control = this.control();
      this.mostrarEnSelector(control.value);
      const suscripcion = control.valueChanges.subscribe((valor) => this.mostrarEnSelector(valor));
      alLimpiar(() => suscripcion.unsubscribe());
    });
  }

  protected elegir(evento: Event): void {
    const control = this.control();
    control.setValue((evento.target as HTMLInputElement).value);
    control.markAsDirty();
  }

  private mostrarEnSelector(valor: string): void {
    if (esColorValido(valor)) this.colorSelector.set(valor.toLowerCase());
  }
}
