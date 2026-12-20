import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MENSAJES_VISTA_PREVIA } from '../../models/mensajes-sitio';
import { FONDO_SITIO, textoLegibleSobre } from '@vitrina/plataforma/cms-render';

/** Fuente genérica detrás de la del cliente, mientras Google Fonts la descarga (`display=swap`). */
const FUENTE_RESPALDO = 'sans-serif';

/**
 * Franja de encabezado, portada y franja secundaria con los colores, el logo y la tipografía elegidos, sin guardar.
 * Es el único lugar, con las muestras de color, donde se pintan los colores del cliente; no es el render real (85).
 */
@Component({
  selector: 'vit-vista-previa-marca',
  imports: [MatIconModule],
  templateUrl: './vista-previa-marca.component.html',
})
export class VistaPreviaMarcaComponent {
  /** Ya validados (`#rrggbb`): quien la usa pasa el último color válido. */
  readonly colorPrimario = input.required<string>();
  readonly colorSecundario = input.required<string>();
  readonly tipografia = input.required<string>();
  readonly logoUrl = input<string | null>(null);

  protected readonly mensajes = MENSAJES_VISTA_PREVIA;
  /** El sitio público tiene fondo blanco también con el tema oscuro del administrador. */
  protected readonly fondo = FONDO_SITIO;
  protected readonly textoSobreFondo = textoLegibleSobre(FONDO_SITIO);
  protected readonly familia = computed(() => `'${this.tipografia()}', ${FUENTE_RESPALDO}`);
  protected readonly textoSobrePrimario = computed(() => textoLegibleSobre(this.colorPrimario()));
  protected readonly textoSobreSecundario = computed(() => textoLegibleSobre(this.colorSecundario()));
}
