import { Component, computed, input } from '@angular/core';
import type { ContenidoMapa } from '../../models/bloque';
import type { CoordenadasMapa } from '../../models/mapa';
import { enlaceComoLlegar } from '../../utils/enlace-como-llegar';
import { CmsMapaComponent } from '../mapa/mapa.component';

/** El mapa, y debajo la dirección con «Cómo llegar»: la alternativa accesible y el respaldo si el mapa no carga. */
@Component({
  selector: 'cms-bloque-mapa',
  imports: [CmsMapaComponent],
  templateUrl: './bloque-mapa.component.html',
  styleUrl: './bloque-mapa.component.css',
})
export class BloqueMapaComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoMapa });
  readonly colorMarcador = input.required<string>();
  /** En la vista previa del editor va en `false`: su escala desalinearía los gestos. */
  readonly interactivo = input(true);

  protected readonly coordenadas = computed<CoordenadasMapa>(() => ({
    latitud: this.contenido().latitud,
    longitud: this.contenido().longitud,
  }));
  protected readonly etiquetaMapa = computed(() => `Mapa: ${this.contenido().direccion}`);
  protected readonly enlaceComoLlegar = computed(() => enlaceComoLlegar(this.coordenadas()));
}
