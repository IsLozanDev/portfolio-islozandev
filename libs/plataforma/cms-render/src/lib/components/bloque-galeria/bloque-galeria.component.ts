import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { DISPOSICION_LATERAL, type ContenidoGaleria, type ImagenesPagina } from '../../models/bloque';
import { ImagenComponent } from '../imagen/imagen.component';

/** Imágenes cuadradas. */
const LADO_IMAGEN = 600;

/**
 * En rejilla, o lateral (84c): la sección queda fija y las imágenes avanzan de lado con el desplazamiento.
 * Sin movimiento, la fila lateral se recorre a mano.
 */
@Component({
  selector: 'cms-bloque-galeria',
  imports: [ImagenComponent, NgTemplateOutlet],
  templateUrl: './bloque-galeria.component.html',
  styleUrl: './bloque-galeria.component.css',
})
export class BloqueGaleriaComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoGaleria });
  readonly imagenes = input.required<ImagenesPagina>();

  protected readonly ladoImagen = LADO_IMAGEN;
  protected readonly esLateral = computed(() => this.contenido().disposicion === DISPOSICION_LATERAL);
}
