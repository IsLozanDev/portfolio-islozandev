import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { claseDeAnimacion } from '../../models/animacion';
import { DISPOSICION_LATERAL, type BloquePagina, type ImagenesPagina } from '../../models/bloque';
import { claseDeFondo, esFondoPropio, fondoDeBloque } from '../../models/fondo';
import { MARCA_RENDER_POR_DEFECTO, type MarcaRender } from '../../models/marca-sitio';
import { MARCO_RENDER_VACIO, type MarcoResuelto } from '../../models/marco';
import { variablesFondo, type VariablesFondo } from '../../utils/variables-fondo';
import { variablesMarca } from '../../utils/variables-marca';
import { BloqueCintaComponent } from '../bloque-cinta/bloque-cinta.component';
import { BloqueGaleriaComponent } from '../bloque-galeria/bloque-galeria.component';
import { BloqueHeroComponent } from '../bloque-hero/bloque-hero.component';
import { BloqueLlamadaAccionComponent } from '../bloque-llamada-accion/bloque-llamada-accion.component';
import { BloqueMapaComponent } from '../bloque-mapa/bloque-mapa.component';
import { BloqueMarcadorComponent } from '../bloque-marcador/bloque-marcador.component';
import { BloqueSecuenciaComponent } from '../bloque-secuencia/bloque-secuencia.component';
import { BloqueServiciosComponent } from '../bloque-servicios/bloque-servicios.component';
import { BloqueTestimoniosComponent } from '../bloque-testimonios/bloque-testimonios.component';
import { BloqueTextoComponent } from '../bloque-texto/bloque-texto.component';
import { CabeceraSitioComponent } from '../cabecera-sitio/cabecera-sitio.component';
import { PieSitioComponent } from '../pie-sitio/pie-sitio.component';

/**
 * Pinta la cabecera, los bloques en orden y el pie con la marca y el marco del sitio (84d). Solo recibe datos: la vista previa del administrador
 * y el SSR del sitio público (85) cambian de dónde salen, no este componente.
 * Cada bloque lleva `data-bloque-id` para que quien lo use sepa en cuál se hizo clic, y su `ancla` como `id`.
 * Cada sección lleva la clase de su fondo (84e), que fija las variables `--seccion-*` que usan los bloques.
 * Sin encapsulación: el `.css` reúne lo común a todos los bloques bajo `.cms-pagina`, y `movimiento.css` las
 * animaciones por desplazamiento (84c), que se apagan con `movimiento` en `false`.
 */
@Component({
  selector: 'cms-pagina',
  imports: [
    BloqueCintaComponent,
    BloqueGaleriaComponent,
    BloqueHeroComponent,
    BloqueLlamadaAccionComponent,
    BloqueMapaComponent,
    BloqueMarcadorComponent,
    BloqueSecuenciaComponent,
    BloqueServiciosComponent,
    BloqueTestimoniosComponent,
    BloqueTextoComponent,
    CabeceraSitioComponent,
    PieSitioComponent,
  ],
  templateUrl: './pagina.component.html',
  styleUrls: ['./pagina.component.css', '../../estilos/movimiento.css'],
  encapsulation: ViewEncapsulation.None,
})
export class PaginaComponent {
  readonly bloques = input.required<readonly BloquePagina[]>();
  readonly marca = input<MarcaRender>(MARCA_RENDER_POR_DEFECTO);
  readonly marco = input<MarcoResuelto>(MARCO_RENDER_VACIO);
  /** La ruta de esta página (`/` la portada): un enlace a una de sus secciones queda en `#ancla`. */
  readonly ruta = input<string | null>(null);
  readonly imagenes = input<ImagenesPagina>({});
  /** Código → nombre de los tipos del producto, que aquí se pintan como marcador. */
  readonly tiposDinamicos = input<Readonly<Record<string, string>>>({});
  readonly movimiento = input(true);
  /** La vista previa del editor los pasa en `false`: se escala con `transform` y eso desalinea los gestos del mapa. */
  readonly mapasInteractivos = input(true);

  protected readonly variables = computed(() => variablesMarca(this.marca()));

  protected clasesDeSeccion(bloque: BloquePagina): string {
    return [claseDeFondo(fondoDeBloque(bloque)), this.claseDeAnimacion(bloque)].filter(Boolean).join(' ');
  }

  /** Con color propio, las variables `--seccion-*` van en línea: no hay una clase por color. */
  protected variablesDeSeccion(bloque: BloquePagina): VariablesFondo | null {
    const fondo = fondoDeBloque(bloque);
    return esFondoPropio(fondo) ? variablesFondo(fondo, this.marca().colorPrimario) : null;
  }

  /** La galería lateral ya se mueve por su cuenta: su `animacion` solo aplica en rejilla. */
  private claseDeAnimacion(bloque: BloquePagina): string {
    if (!this.movimiento() || bloque.contenido['disposicion'] === DISPOSICION_LATERAL) return '';
    return claseDeAnimacion(bloque.tipo, bloque.contenido['animacion']);
  }

  protected nombreDelTipo(tipo: string): string {
    return this.tiposDinamicos()[tipo] ?? tipo;
  }
}
