import { Component, computed, input, output } from '@angular/core';
import { ChipEstadoComponent, type TonoEstado } from '@vitrina/shared/ui';
import type { TotalesPorEstado } from '../../models/comprobante-monitor';
import { ESTADOS_COMPROBANTE, ETIQUETAS_ESTADO_COMPROBANTE, TONOS_ESTADO_COMPROBANTE, type EstadoComprobante } from '../../models/estado-comprobante';
import { MENSAJES_MONITOR } from '../../models/mensajes-monitor';
import { conSeparadorMiles } from '../../utils/monto';

interface Contador {
  estado: EstadoComprobante;
  etiqueta: string;
  tono: TonoEstado;
  cantidad: string;
}

/** Seis contadores por estado: pulsar uno lo elige como filtro y pulsar el activo lo quita (artboard FE-Monitor). */
@Component({
  selector: 'vit-totales-estado',
  imports: [ChipEstadoComponent],
  templateUrl: './totales-estado.component.html',
})
export class TotalesEstadoComponent {
  readonly totales = input.required<TotalesPorEstado>();
  readonly activo = input<EstadoComprobante | undefined>(undefined);
  /** El estado pulsado, o `undefined` si se pulsó el activo. */
  readonly alternar = output<EstadoComprobante | undefined>();

  protected readonly etiquetaGrupo = MENSAJES_MONITOR.totales;
  protected readonly contadores = computed<Contador[]>(() =>
    ESTADOS_COMPROBANTE.map((estado) => ({
      estado,
      etiqueta: ETIQUETAS_ESTADO_COMPROBANTE[estado],
      tono: TONOS_ESTADO_COMPROBANTE[estado],
      cantidad: conSeparadorMiles(this.totales()[estado]),
    })),
  );

  protected pulsar(estado: EstadoComprobante): void {
    this.alternar.emit(estado === this.activo() ? undefined : estado);
  }
}
