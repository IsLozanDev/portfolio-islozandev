import { Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ImagenesPaginaService } from '../../services/imagenes-pagina.service';

/** Miniatura de 40 px en la cabecera de un ítem plegable (84e): la imagen subida o, sin ella, el ícono del tipo. */
@Component({
  selector: 'vit-miniatura-item',
  imports: [MatIconModule],
  templateUrl: './miniatura-item.component.html',
  host: { class: 'block shrink-0' },
})
export class MiniaturaItemComponent {
  readonly archivoId = input<string | null>(null);
  readonly icono = input.required<string>();

  private readonly imagenes = inject(ImagenesPaginaService);
  protected readonly url = computed(() => {
    const archivoId = this.archivoId();
    return archivoId ? (this.imagenes.urls()[archivoId] ?? null) : null;
  });
}
