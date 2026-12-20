import { Component, computed, input } from '@angular/core';
import type { MarcoResuelto } from '../../models/marco';
import { enlacesPublicados, hrefDeEnlace } from '../../utils/enlaces-navegacion';

const TEXTO_LOGO = 'Logo del sitio';

/**
 * Logo, nombre y navegación publicada, fija arriba. En móvil los enlaces pasan a un `<details>` «Menú»:
 * sin JavaScript, para que funcione igual en el SSR del sitio público (85).
 */
@Component({
  selector: 'cms-cabecera-sitio',
  templateUrl: './cabecera-sitio.component.html',
  styleUrl: './cabecera-sitio.component.css',
})
export class CabeceraSitioComponent {
  readonly marco = input.required<MarcoResuelto>();
  readonly logoUrl = input<string | null>(null);
  /** La ruta de la página que se muestra, para que un enlace a una de sus secciones sea solo `#ancla`. */
  readonly ruta = input<string | null>(null);

  protected readonly textoLogo = TEXTO_LOGO;
  protected readonly enlaces = computed(() =>
    enlacesPublicados(this.marco()).map((enlace) => ({ etiqueta: enlace.etiqueta, href: hrefDeEnlace(enlace, this.ruta()) })),
  );
  protected readonly visible = computed(() => !!this.logoUrl() || !!this.marco().nombre || this.enlaces().length > 0);
}
