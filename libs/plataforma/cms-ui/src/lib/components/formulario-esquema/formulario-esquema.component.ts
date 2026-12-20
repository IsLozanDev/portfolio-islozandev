import { Component, input } from '@angular/core';
import { ReactiveFormsModule, type FormControl } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import type { FormularioEsquema } from '../../utils/formulario-esquema';

/** Formulario de un bloque del producto, desde el esquema de `GET /tipos-bloque`: un producto nuevo no toca `cms-ui`. */
@Component({
  selector: 'vit-formulario-esquema',
  imports: [ReactiveFormsModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MensajeBloquePipe],
  templateUrl: './formulario-esquema.component.html',
})
export class FormularioEsquemaComponent {
  readonly formulario = input.required<FormularioEsquema>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;

  protected control(nombre: string): FormControl {
    return this.formulario().grupo.controls[nombre] as FormControl;
  }
}
