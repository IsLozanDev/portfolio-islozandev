import { Component, input } from '@angular/core';
import type { ContenidoHero, ImagenesPagina } from '../../models/bloque';
import { BotonAccionComponent } from '../boton-accion/boton-accion.component';
import { ImagenComponent } from '../imagen/imagen.component';

/** Proporción 4:3 de la imagen de portada. */
const ANCHO_IMAGEN = 1200;
const ALTO_IMAGEN = 900;

@Component({
  selector: 'cms-bloque-hero',
  imports: [BotonAccionComponent, ImagenComponent],
  templateUrl: './bloque-hero.component.html',
  styleUrl: './bloque-hero.component.css',
})
export class BloqueHeroComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoHero });
  readonly imagenes = input.required<ImagenesPagina>();

  protected readonly anchoImagen = ANCHO_IMAGEN;
  protected readonly altoImagen = ALTO_IMAGEN;
}
