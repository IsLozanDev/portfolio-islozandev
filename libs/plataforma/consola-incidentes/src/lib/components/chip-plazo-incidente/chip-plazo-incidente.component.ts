import { Component, computed, inject, input } from '@angular/core';
import { ChipEstadoComponent } from '@vitrina/shared/ui';
import type { EstadoIncidente } from '../../models/estados-incidente';
import { RelojMinutoService } from '../../services/reloj-minuto.service';
import { plazoDeIncidente } from '../../utils/plazo';

/** Plazo de 48 h para notificar a la ANPD, recalculado cada minuto desde `vence_en` (spec 66). */
@Component({
  selector: 'vit-chip-plazo-incidente',
  imports: [ChipEstadoComponent],
  templateUrl: './chip-plazo-incidente.component.html',
})
export class ChipPlazoIncidenteComponent {
  private readonly reloj = inject(RelojMinutoService);

  readonly estado = input.required<EstadoIncidente>();
  readonly venceEn = input<Date | null>(null);

  protected readonly plazo = computed(() => plazoDeIncidente(this.estado(), this.venceEn(), this.reloj.ahora()));
}
