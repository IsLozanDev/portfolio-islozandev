import { Component, computed, input } from '@angular/core';
import { ChipEstadoComponent } from '@vitrina/shared/ui';
import { MENSAJES_PLAZO_ARCO } from '../../models/mensajes-arco';
import { plazoDeSolicitud, type DatosPlazoArco } from '../../utils/plazo-arco';

/** Plazo en días hábiles con el dato de la API (spec 67): el front no recalcula feriados ni sábados. */
@Component({
  selector: 'vit-chip-plazo-arco',
  imports: [ChipEstadoComponent],
  templateUrl: './chip-plazo-arco.component.html',
  host: { class: 'inline-flex items-center gap-1 whitespace-nowrap' },
})
export class ChipPlazoArcoComponent {
  readonly solicitud = input.required<DatosPlazoArco>();

  protected readonly textoProrrogada = MENSAJES_PLAZO_ARCO.prorrogada;
  protected readonly plazo = computed(() => plazoDeSolicitud(this.solicitud()));
}
