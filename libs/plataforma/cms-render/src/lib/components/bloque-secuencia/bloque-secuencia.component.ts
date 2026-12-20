import { Component, computed, input } from '@angular/core';
import type { ContenidoSecuencia, ImagenesPagina } from '../../models/bloque';
import { ImagenComponent } from '../imagen/imagen.component';

/** Base y capas cuadradas, del mismo tamaño: el formulario recomienda 1000 × 1000 px. */
const LADO_CAPA = 1000;

/**
 * Secuencia por pasos (84c): la sección queda fija y cada tramo de desplazamiento deja caer una capa sobre la base
 * y muestra su paso. Sin movimiento, la lista de pasos va junto al plato armado con todas las capas.
 * La escena es una sola imagen para el lector de pantalla: su etiqueta reúne la base y las capas.
 */
@Component({
  selector: 'cms-bloque-secuencia',
  imports: [ImagenComponent],
  templateUrl: './bloque-secuencia.component.html',
  styleUrl: './bloque-secuencia.component.css',
})
export class BloqueSecuenciaComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoSecuencia });
  readonly imagenes = input.required<ImagenesPagina>();

  protected readonly ladoCapa = LADO_CAPA;
  protected readonly etiquetaEscena = computed(() => etiquetaDeLaEscena(this.contenido()));
}

function etiquetaDeLaEscena({ base, capas }: ContenidoSecuencia): string {
  return `${base.alt}, con ${capas.map((capa) => capa.imagen.alt).join(', ')}`;
}
