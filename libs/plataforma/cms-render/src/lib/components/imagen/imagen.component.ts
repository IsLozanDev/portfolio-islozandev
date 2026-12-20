import { Component, computed, input } from '@angular/core';
import type { ImagenBloque, ImagenesPagina } from '../../models/bloque';

/** Imagen de un bloque con su espacio reservado; sin URL, un recuadro gris con el texto alternativo. */
@Component({
  selector: 'cms-imagen',
  templateUrl: './imagen.component.html',
  styleUrl: './imagen.component.css',
  host: { '[style.aspect-ratio]': 'ancho() + " / " + alto()', '[class.contener]': 'encuadre() === "contener"' },
})
export class ImagenComponent {
  readonly imagen = input.required<ImagenBloque>();
  readonly imagenes = input.required<ImagenesPagina>();
  /** Proporción y tamaño intrínseco reservado antes de que la imagen cargue. */
  readonly ancho = input.required<number>();
  readonly alto = input.required<number>();
  /** `contener`: la imagen entera, sin recorte ni fondo; para capas con transparencia (84c). */
  readonly encuadre = input<'cubrir' | 'contener'>('cubrir');

  protected readonly url = computed(() => this.imagenes()[this.imagen().archivo_id] ?? null);
}
