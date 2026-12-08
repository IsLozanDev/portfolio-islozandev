import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MENSAJES_UI } from '../../models/mensajes-ui';

/** Va dentro del `<form>`: «Guardar» es `type="submit"` y dispara su `ngSubmit`. */
@Component({
  selector: 'vit-acciones-formulario',
  imports: [MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './acciones-formulario.component.html',
})
export class AccionesFormularioComponent {
  readonly guardando = input<boolean>(false);
  /** Deshabilita «Guardar» sin el indicador, p. ej. mientras el formulario tiene errores locales. */
  readonly deshabilitado = input<boolean>(false);
  readonly textoGuardar = input<string>(MENSAJES_UI.guardar);
  /** «Descartar» cuando el formulario no se cierra al cancelar, como la marca del sitio (spec 83b). */
  readonly textoCancelar = input<string>(MENSAJES_UI.cancelar);
  /** Con valor, se ve junto al indicador mientras guarda, p. ej. «Descargando…» (spec 119b). Sin él, solo el indicador. */
  readonly textoGuardando = input<string>();
  readonly cancelar = output<void>();

  protected readonly textoGuardandoPorDefecto = MENSAJES_UI.guardando;
}
