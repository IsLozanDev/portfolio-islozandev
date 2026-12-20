import { Component, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { CampoAccionComponent } from '../campo-accion/campo-accion.component';
import { CampoAnimacionComponent } from '../campo-animacion/campo-animacion.component';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { LIMITES_BLOQUE, type FormularioLlamadaAccion } from '../../utils/formularios-bloque';

/** Formulario del bloque «Llamada a la acción». */
@Component({
  selector: 'vit-formulario-llamada-accion',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MensajeBloquePipe, CampoAccionComponent, CampoAnimacionComponent],
  templateUrl: './formulario-llamada-accion.component.html',
})
export class FormularioLlamadaAccionComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioLlamadaAccion });

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
}
