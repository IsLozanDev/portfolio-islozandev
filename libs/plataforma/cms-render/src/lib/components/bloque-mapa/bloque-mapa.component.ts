import { Component, input } from '@angular/core';
import type { ContenidoMapa } from '../../models/bloque';

/** Sin proveedor de mapas: la dirección y las coordenadas en un recuadro (el mapa real llega con el 85). */
@Component({
  selector: 'cms-bloque-mapa',
  templateUrl: './bloque-mapa.component.html',
})
export class BloqueMapaComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoMapa });
}
