import { afterNextRender, Component, computed, DestroyRef, inject, input, output, signal, viewChild, type ElementRef } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MARCA_RENDER_POR_DEFECTO, PaginaComponent, type BloquePagina, type ImagenesPagina, type MarcaRender } from '@vitrina/plataforma/cms-render';
import { MENSAJES_VISTA_PREVIA } from '../../models/mensajes-pagina';

export type AnchoVistaPrevia = 'escritorio' | 'movil';

/** El ancho al que se diseña el sitio en escritorio; se escala al espacio disponible. */
export const ANCHO_ESCRITORIO_PX = 1280;
export const ANCHO_MOVIL_PX = 390;
const ESCALA_MAXIMA = 1;
const SELECTOR_BLOQUE = '[data-bloque-id]';
const ATRIBUTO_BLOQUE = 'data-bloque-id';

/**
 * Columna «Vista previa» del editor (spec 84b): `cms-pagina` con el borrador local y la marca del sitio. En escritorio
 * pinta a 1280 px y escala con `transform: scale`; en móvil, a 390 px. Las consultas de contenedor de `cms-render`
 * reacomodan el contenido según ese ancho, no según la ventana.
 */
@Component({
  selector: 'vit-vista-previa-pagina',
  imports: [MatIconModule, PaginaComponent],
  templateUrl: './vista-previa-pagina.component.html',
  styleUrl: './vista-previa-pagina.component.css',
})
export class VistaPreviaPaginaComponent {
  readonly bloques = input.required<readonly BloquePagina[]>();
  readonly marca = input<MarcaRender>(MARCA_RENDER_POR_DEFECTO);
  readonly imagenes = input<ImagenesPagina>({});
  readonly tiposDinamicos = input<Readonly<Record<string, string>>>({});
  /** El bloque en que se hizo clic, para resaltarlo en la lista. */
  readonly bloqueElegido = output<string>();

  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');
  private readonly contenido = viewChild.required<ElementRef<HTMLElement>>('contenido');

  protected readonly mensajes = MENSAJES_VISTA_PREVIA;
  protected readonly modo = signal<AnchoVistaPrevia>('escritorio');
  private readonly anchoDisponible = signal(ANCHO_ESCRITORIO_PX);
  private readonly altoContenido = signal(0);

  protected readonly ancho = computed(() => (this.modo() === 'escritorio' ? ANCHO_ESCRITORIO_PX : ANCHO_MOVIL_PX));
  protected readonly escala = computed(() => Math.min(ESCALA_MAXIMA, this.anchoDisponible() / this.ancho()));
  protected readonly transformacion = computed(() => `scale(${this.escala()})`);
  /** El marco ocupa lo que se ve ya escalado; si no, el lienzo reservaría el ancho y el alto sin escalar. */
  protected readonly anchoMarco = computed(() => this.ancho() * this.escala());
  /** Sin medir todavía, alto automático. */
  protected readonly altoMarco = computed(() => (this.altoContenido() > 0 ? this.altoContenido() * this.escala() : null));

  constructor() {
    const destruccion = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observador = new ResizeObserver(() => this.medir());
      observador.observe(this.lienzo().nativeElement);
      observador.observe(this.contenido().nativeElement);
      destruccion.onDestroy(() => observador.disconnect());
    });
  }

  protected elegirModo(modo: AnchoVistaPrevia): void {
    this.modo.set(modo);
  }

  protected alHacerClic(evento: MouseEvent): void {
    evento.preventDefault();
    const bloque = (evento.target as HTMLElement | null)?.closest(SELECTOR_BLOQUE);
    const bloqueId = bloque?.getAttribute(ATRIBUTO_BLOQUE);
    if (bloqueId) this.bloqueElegido.emit(bloqueId);
  }

  private medir(): void {
    const lienzo = this.lienzo().nativeElement;
    const estilo = getComputedStyle(lienzo);
    this.anchoDisponible.set(lienzo.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight));
    this.altoContenido.set(this.contenido().nativeElement.offsetHeight);
  }
}
