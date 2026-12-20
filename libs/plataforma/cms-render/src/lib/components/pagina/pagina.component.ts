import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import type { BloquePagina, ImagenesPagina } from '../../models/bloque';
import { MARCA_RENDER_POR_DEFECTO, type MarcaRender } from '../../models/marca-sitio';
import { variablesMarca } from '../../utils/variables-marca';
import { BloqueGaleriaComponent } from '../bloque-galeria/bloque-galeria.component';
import { BloqueHeroComponent } from '../bloque-hero/bloque-hero.component';
import { BloqueLlamadaAccionComponent } from '../bloque-llamada-accion/bloque-llamada-accion.component';
import { BloqueMapaComponent } from '../bloque-mapa/bloque-mapa.component';
import { BloqueMarcadorComponent } from '../bloque-marcador/bloque-marcador.component';
import { BloqueServiciosComponent } from '../bloque-servicios/bloque-servicios.component';
import { BloqueTestimoniosComponent } from '../bloque-testimonios/bloque-testimonios.component';
import { BloqueTextoComponent } from '../bloque-texto/bloque-texto.component';

const TEXTO_LOGO = 'Logo del sitio';

/**
 * Pinta los bloques en orden con la marca del sitio. Solo recibe datos: la vista previa del administrador
 * y el SSR del sitio público (85) cambian de dónde salen, no este componente.
 * Cada bloque lleva `data-bloque-id` para que quien lo use sepa en cuál se hizo clic.
 * Sin encapsulación: el `.css` reúne lo común a todos los bloques bajo `.cms-pagina`.
 */
@Component({
  selector: 'cms-pagina',
  imports: [
    BloqueGaleriaComponent,
    BloqueHeroComponent,
    BloqueLlamadaAccionComponent,
    BloqueMapaComponent,
    BloqueMarcadorComponent,
    BloqueServiciosComponent,
    BloqueTestimoniosComponent,
    BloqueTextoComponent,
  ],
  templateUrl: './pagina.component.html',
  styleUrl: './pagina.component.css',
  encapsulation: ViewEncapsulation.None,
})
export class PaginaComponent {
  readonly bloques = input.required<readonly BloquePagina[]>();
  readonly marca = input<MarcaRender>(MARCA_RENDER_POR_DEFECTO);
  readonly imagenes = input<ImagenesPagina>({});
  /** Código → nombre de los tipos del producto, que aquí se pintan como marcador. */
  readonly tiposDinamicos = input<Readonly<Record<string, string>>>({});

  protected readonly variables = computed(() => variablesMarca(this.marca()));
  protected readonly textoLogo = TEXTO_LOGO;

  protected nombreDelTipo(tipo: string): string {
    return this.tiposDinamicos()[tipo] ?? tipo;
  }
}
