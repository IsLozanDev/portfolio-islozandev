import { Component, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { CampoAccionComponent } from '../campo-accion/campo-accion.component';
import { CampoAnimacionComponent } from '../campo-animacion/campo-animacion.component';
import { CampoImagenComponent } from '../campo-imagen/campo-imagen.component';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { LIMITES_BLOQUE, type FormularioHero } from '../../utils/formularios-bloque';

/** Formulario del bloque «Encabezado destacado». */
@Component({
  selector: 'vit-formulario-hero',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MensajeBloquePipe, CampoAccionComponent, CampoImagenComponent, CampoAnimacionComponent],
  templateUrl: './formulario-hero.component.html',
})
export class FormularioHeroComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioHero });
  readonly paginaId = input.required<string>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
}
