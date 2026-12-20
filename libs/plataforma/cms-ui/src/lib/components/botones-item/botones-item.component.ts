import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';

/** «Subir», «Bajar» y «Quitar» de un ítem de una lista interna de bloque (imágenes, servicios, testimonios). */
@Component({
  selector: 'vit-botones-item',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './botones-item.component.html',
})
export class BotonesItemComponent {
  /** Lo que sigue a «Subir», «Bajar» y «Quitar» en la etiqueta accesible, p. ej. «la imagen 2». */
  readonly descripcion = input.required<string>();
  readonly primero = input(false);
  readonly ultimo = input(false);
  readonly subir = output<void>();
  readonly bajar = output<void>();
  readonly quitar = output<void>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
}
