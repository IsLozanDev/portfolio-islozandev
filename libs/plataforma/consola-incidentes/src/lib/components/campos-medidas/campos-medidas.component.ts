import { Component, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { LONGITUD_MAXIMA_MEDIDAS } from '../../models/limites-incidente';
import { MENSAJES_ACCIONES_INCIDENTE } from '../../models/mensajes-incidentes';
import { mensajeDeError, type GrupoMedidas } from '../../utils/formulario-incidente';
import { CampoCategoriasComponent } from '../campo-categorias/campo-categorias.component';

/** Categorías, titulares estimados y medidas: lo que se registra, se confirma y se actualiza de un incidente. */
@Component({
  selector: 'vit-campos-medidas',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, CampoCategoriasComponent],
  templateUrl: './campos-medidas.component.html',
  host: { class: 'block' },
})
export class CamposMedidasComponent {
  readonly grupo = input.required<GrupoMedidas>();

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  protected readonly maximoMedidas = LONGITUD_MAXIMA_MEDIDAS;
  protected readonly mensajeDeError = mensajeDeError;
}
