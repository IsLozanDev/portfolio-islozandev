import { Component, input } from '@angular/core';
import type { ContenidoTestimonios, ImagenesPagina } from '../../models/bloque';
import { ImagenComponent } from '../imagen/imagen.component';

/** Foto cuadrada del autor. */
const LADO_FOTO = 96;

@Component({
  selector: 'cms-bloque-testimonios',
  imports: [ImagenComponent],
  templateUrl: './bloque-testimonios.component.html',
  styleUrl: './bloque-testimonios.component.css',
})
export class BloqueTestimoniosComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoTestimonios });
  readonly imagenes = input.required<ImagenesPagina>();

  protected readonly ladoFoto = LADO_FOTO;
}
