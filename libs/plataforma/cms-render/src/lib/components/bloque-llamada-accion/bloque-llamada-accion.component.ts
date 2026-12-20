import { Component, input } from '@angular/core';
import type { ContenidoLlamadaAccion } from '../../models/bloque';
import { BotonAccionComponent } from '../boton-accion/boton-accion.component';

@Component({
  selector: 'cms-bloque-llamada-accion',
  imports: [BotonAccionComponent],
  templateUrl: './bloque-llamada-accion.component.html',
  styleUrl: './bloque-llamada-accion.component.css',
})
export class BloqueLlamadaAccionComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoLlamadaAccion });
}
