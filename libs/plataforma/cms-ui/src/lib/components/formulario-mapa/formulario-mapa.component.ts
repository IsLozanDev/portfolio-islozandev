import { Component, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { CampoAnimacionComponent } from '../campo-animacion/campo-animacion.component';
import { CampoUbicacionComponent } from '../campo-ubicacion/campo-ubicacion.component';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { LIMITES_BLOQUE, type FormularioMapa } from '../../utils/formularios-bloque';

/** Formulario del bloque «Mapa»: dirección, el selector sobre el mapa y las coordenadas, que también se escriben a mano. */
@Component({
  selector: 'vit-formulario-mapa',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MensajeBloquePipe, CampoAnimacionComponent, CampoUbicacionComponent],
  templateUrl: './formulario-mapa.component.html',
})
export class FormularioMapaComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioMapa });
  /** El primario de la marca del sitio, para el marcador. */
  readonly colorMarcador = input.required<string>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
}
