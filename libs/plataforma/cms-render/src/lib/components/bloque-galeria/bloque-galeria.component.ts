import { Component, input } from '@angular/core';
import type { ContenidoGaleria, ImagenesPagina } from '../../models/bloque';
import { ImagenComponent } from '../imagen/imagen.component';

/** Imágenes cuadradas. */
const LADO_IMAGEN = 600;

@Component({
  selector: 'cms-bloque-galeria',
  imports: [ImagenComponent],
  templateUrl: './bloque-galeria.component.html',
  styleUrl: './bloque-galeria.component.css',
})
export class BloqueGaleriaComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoGaleria });
  readonly imagenes = input.required<ImagenesPagina>();

  protected readonly ladoImagen = LADO_IMAGEN;
}
