import { Component, input } from '@angular/core';
import type { ContenidoServicios } from '../../models/bloque';

@Component({
  selector: 'cms-bloque-servicios',
  templateUrl: './bloque-servicios.component.html',
  styleUrl: './bloque-servicios.component.css',
})
export class BloqueServiciosComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoServicios });
}
