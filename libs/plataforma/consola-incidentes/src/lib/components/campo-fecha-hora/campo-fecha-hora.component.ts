import { Component, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { provideFechaPeru } from '@vitrina/shared/ui';
import { mensajeDeError, type GrupoFechaHora } from '../../utils/formulario-incidente';

/** Fecha (datepicker) y hora de Perú; el error de rango (futura, anterior al conocimiento) sale bajo la hora. */
@Component({
  selector: 'vit-campo-fecha-hora',
  imports: [ReactiveFormsModule, MatDatepickerModule, MatFormFieldModule, MatInputModule],
  providers: [provideFechaPeru()],
  templateUrl: './campo-fecha-hora.component.html',
  host: { class: 'block' },
})
export class CampoFechaHoraComponent {
  readonly grupo = input.required<GrupoFechaHora>();
  readonly etiquetaFecha = input.required<string>();
  readonly etiquetaHora = input.required<string>();
  readonly ayuda = input<string>('');
  /** Prefijo de los `data-campo` de los dos controles, p. ej. `conocimiento`. */
  readonly nombre = input.required<string>();

  protected readonly mensajeDeError = mensajeDeError;
}
