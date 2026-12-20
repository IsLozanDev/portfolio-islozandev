import { Component, input } from '@angular/core';

const TEXTO_MARCADOR = 'Se completa en el sitio publicado';

/** Bloque del producto o de un tipo desconocido: sus datos llegan con el sitio publicado (85). */
@Component({
  selector: 'cms-bloque-marcador',
  templateUrl: './bloque-marcador.component.html',
})
export class BloqueMarcadorComponent {
  readonly nombre = input.required<string>();

  protected readonly texto = TEXTO_MARCADOR;
}
