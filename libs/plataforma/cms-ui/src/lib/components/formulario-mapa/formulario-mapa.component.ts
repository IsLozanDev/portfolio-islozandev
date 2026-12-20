import { Component, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { CampoAnimacionComponent } from '../campo-animacion/campo-animacion.component';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { LIMITES_BLOQUE, type FormularioMapa } from '../../utils/formularios-bloque';

/** Formulario del bloque «Mapa»: dirección y coordenadas, sin selector en mapa. */
@Component({
  selector: 'vit-formulario-mapa',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MensajeBloquePipe, CampoAnimacionComponent],
  templateUrl: './formulario-mapa.component.html',
})
export class FormularioMapaComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioMapa });

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
}
