import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PieSitioComponent, variablesMarca, type MarcaRender, type MarcoResuelto } from '@vitrina/plataforma/cms-render';
import { MENSAJES_MARCO } from '../../models/mensajes-sitio';

/**
 * El pie real de `cms-render`, pintado a 960 px y reducido para que entre al lado del formulario: así muestra las
 * cuatro columnas del escritorio. `inert`: sus enlaces no navegan ni reciben el foco.
 */
@Component({
  selector: 'vit-vista-previa-marco',
  imports: [MatIconModule, PieSitioComponent],
  templateUrl: './vista-previa-marco.component.html',
  styleUrl: './vista-previa-marco.component.css',
})
export class VistaPreviaMarcoComponent {
  readonly marco = input.required<MarcoResuelto>();
  readonly marca = input.required<MarcaRender>();

  protected readonly mensajes = MENSAJES_MARCO;
  protected readonly variables = computed(() => variablesMarca(this.marca()));
}
