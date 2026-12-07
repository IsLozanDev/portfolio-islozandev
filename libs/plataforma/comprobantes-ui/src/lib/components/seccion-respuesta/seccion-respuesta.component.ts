import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { DetalleMonitor } from '../../models/comprobante-monitor';
import { MENSAJES_DETALLE_MONITOR } from '../../models/mensajes-monitor';
import { formatoFechaHoraCorta } from '../../utils/fechas';

/** Código, descripción y observaciones de SUNAT; sin respuesta todavía, remite a «Envíos». */
@Component({
  selector: 'vit-seccion-respuesta',
  imports: [MatIconModule],
  templateUrl: './seccion-respuesta.component.html',
})
export class SeccionRespuestaComponent {
  readonly detalle = input.required<DetalleMonitor>();

  protected readonly mensajes = MENSAJES_DETALLE_MONITOR;
  protected readonly respondidoEl = computed(() => {
    const respondidoEn = this.detalle().respondidoEn;
    return respondidoEn ? formatoFechaHoraCorta(respondidoEn) : null;
  });
}
