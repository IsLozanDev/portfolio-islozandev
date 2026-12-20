import { Component, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { LIMITES_BLOQUE, type GrupoAccion } from '../../utils/formularios-bloque';

/** Botón de un bloque: texto y enlace (ruta del sitio, https://, mailto: o tel:). */
@Component({
  selector: 'vit-campo-accion',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MensajeBloquePipe],
  templateUrl: './campo-accion.component.html',
})
export class CampoAccionComponent {
  readonly grupo = input.required<GrupoAccion>();
  readonly etiqueta = input.required<string>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
}
