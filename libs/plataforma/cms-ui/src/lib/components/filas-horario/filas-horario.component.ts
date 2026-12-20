import { Component, input } from '@angular/core';
import { ReactiveFormsModule, type FormArray } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { LIMITES_MARCO } from '../../models/marco';
import { MENSAJES_MARCO } from '../../models/mensajes-sitio';
import { MensajeMarcoPipe } from '../../pipes/mensaje-marco.pipe';
import { grupoFilaHorario, type GrupoFilaHorario } from '../../utils/formulario-marco';
import { ListaEditable } from '../../utils/lista-editable';

/** Filas «Días» y «Horas» del horario, hasta siete, con «Agregar fila» y «Quitar». */
@Component({
  selector: 'vit-filas-horario',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MensajeMarcoPipe],
  templateUrl: './filas-horario.component.html',
})
export class FilasHorarioComponent {
  readonly filas = input.required<FormArray<GrupoFilaHorario>>();
  readonly editable = input(false);

  protected readonly mensajes = MENSAJES_MARCO;
  protected readonly maximoTexto = LIMITES_MARCO.textoHorario;
  protected readonly lista = new ListaEditable(() => this.filas(), grupoFilaHorario, LIMITES_MARCO.filasHorario);
}
