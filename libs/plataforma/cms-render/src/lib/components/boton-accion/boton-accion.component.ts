import { Component, computed, input } from '@angular/core';
import type { AccionBloque } from '../../models/bloque';
import { esEnlacePermitido } from '../../utils/markdown';

/** Botón con los colores de la marca. Un enlace con un esquema no admitido se pinta sin `href`. */
@Component({
  selector: 'cms-boton-accion',
  templateUrl: './boton-accion.component.html',
  styleUrl: './boton-accion.component.css',
})
export class BotonAccionComponent {
  readonly accion = input.required<AccionBloque>();

  protected readonly enlaceValido = computed(() => esEnlacePermitido(this.accion().enlace));
}
