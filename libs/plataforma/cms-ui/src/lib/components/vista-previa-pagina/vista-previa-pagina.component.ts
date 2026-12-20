import { afterNextRender, Component, computed, DestroyRef, inject, input, output, signal, viewChild, type ElementRef } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  MARCA_RENDER_POR_DEFECTO,
  MARCO_RENDER_VACIO,
  PaginaComponent,
  type BloquePagina,
  type ImagenesPagina,
  type MarcaRender,
  type MarcoResuelto,
} from '@vitrina/plataforma/cms-render';
import { MENSAJES_VISTA_PREVIA } from '../../models/mensajes-pagina';
import { navegadorAnimaPorDesplazamiento } from '../../utils/soporte-movimiento';

export type AnchoVistaPrevia = 'escritorio' | 'movil';

/** El ancho al que se diseña el sitio en escritorio; se escala al espacio disponible. */
export const ANCHO_ESCRITORIO_PX = 1280;
export const ANCHO_MOVIL_PX = 390;
/** Alto del marco en pantalla, ya escalado: el sitio se recorre dentro de él (84c). */
export const ALTO_MARCO_PX = 720;
const ESCALA_MAXIMA = 1;
const SELECTOR_BLOQUE = '[data-bloque-id]';
const ATRIBUTO_BLOQUE = 'data-bloque-id';
const SELECTOR_ENLACE = 'a';
const SELECTOR_SECCION_CON_ANCLA = 'section[id]';
const PREFIJO_ANCLA = '#';
const SIN_MOVIMIENTO = '(prefers-reduced-motion: reduce)';

/**
 * Columna «Vista previa» del editor (spec 84b): `cms-pagina` con el borrador local y la marca del sitio. En escritorio
 * pinta a 1280 px y escala con `zoom`; en móvil, a 390 px. Las consultas de contenedor de `cms-render`
 * reacomodan el contenido según ese ancho, no según la ventana.
 * El marco tiene alto fijo y desplazamiento propio (84c): las animaciones siguen su desplazamiento, no el del admin,
 * y `--cms-alto-visor` les da su alto sin escalar para las secciones fijas. `zoom` y no `transform: scale`, porque
 * el desplazamiento del marco mediría el alto sin escalar y dejaría un tramo en blanco al final.
 */
@Component({
  selector: 'vit-vista-previa-pagina',
  imports: [MatIconModule, MatSlideToggleModule, PaginaComponent],
  templateUrl: './vista-previa-pagina.component.html',
  styleUrl: './vista-previa-pagina.component.css',
})
export class VistaPreviaPaginaComponent {
  readonly bloques = input.required<readonly BloquePagina[]>();
  readonly marca = input<MarcaRender>(MARCA_RENDER_POR_DEFECTO);
  /** Cabecera y pie del sitio (84d): se muestran atenuados, se editan en «Sitio web». */
  readonly marcoSitio = input<MarcoResuelto>(MARCO_RENDER_VACIO);
  /** La ruta de esta página, para que sus enlaces de sección queden en `#ancla`. */
  readonly ruta = input<string | null>(null);
  readonly imagenes = input<ImagenesPagina>({});
  readonly tiposDinamicos = input<Readonly<Record<string, string>>>({});
  /** El bloque en que se hizo clic, para resaltarlo en la lista. */
  readonly bloqueElegido = output<string>();

  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');
  private readonly marco = viewChild.required<ElementRef<HTMLElement>>('marco');

  protected readonly mensajes = MENSAJES_VISTA_PREVIA;
  protected readonly modo = signal<AnchoVistaPrevia>('escritorio');
  protected readonly movimiento = signal(true);
  protected readonly sinSoporteMovimiento = !navegadorAnimaPorDesplazamiento();
  protected readonly altoMarco = ALTO_MARCO_PX;
  protected readonly conMarco = computed(() => !!this.marcoSitio().nombre);
  private readonly anchoDisponible = signal(ANCHO_ESCRITORIO_PX);
  /** La barra de desplazamiento del marco ocupa ancho: se descuenta para no tapar el borde derecho del sitio. */
  private readonly anchoBarra = signal(0);

  protected readonly ancho = computed(() => (this.modo() === 'escritorio' ? ANCHO_ESCRITORIO_PX : ANCHO_MOVIL_PX));
  protected readonly escala = computed(() => Math.min(ESCALA_MAXIMA, (this.anchoDisponible() - this.anchoBarra()) / this.ancho()));
  /** El marco ocupa lo que se ve ya escalado; si no, el lienzo reservaría el ancho y el alto sin escalar. */
  protected readonly anchoMarco = computed(() => this.ancho() * this.escala() + this.anchoBarra());
  protected readonly altoVisor = computed(() => `${ALTO_MARCO_PX / this.escala()}px`);

  constructor() {
    const destruccion = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observador = new ResizeObserver(() => this.medir());
      observador.observe(this.lienzo().nativeElement);
      destruccion.onDestroy(() => observador.disconnect());
    });
  }

  protected elegirModo(modo: AnchoVistaPrevia): void {
    this.modo.set(modo);
  }

  /**
   * Un enlace a una sección de esta página desplaza el marco hasta ella; ningún otro navega, para no salir del
   * editor. El «Menú» de móvil (`<details>`) sí se abre. Un clic dentro de un bloque, aunque sea en un enlace, lo elige.
   */
  protected alHacerClic(evento: MouseEvent): void {
    const objetivo = evento.target as HTMLElement | null;
    const enlace = objetivo?.closest(SELECTOR_ENLACE);
    if (enlace) {
      evento.preventDefault();
      this.irASeccion(enlace.getAttribute('href') ?? '');
    }
    const bloqueId = objetivo?.closest(SELECTOR_BLOQUE)?.getAttribute(ATRIBUTO_BLOQUE);
    if (bloqueId) this.bloqueElegido.emit(bloqueId);
  }

  private irASeccion(href: string): void {
    if (!href.startsWith(PREFIJO_ANCLA)) return;
    const ancla = href.slice(PREFIJO_ANCLA.length);
    const marco = this.marco().nativeElement;
    const seccion = Array.from(marco.querySelectorAll<HTMLElement>(SELECTOR_SECCION_CON_ANCLA)).find((candidata) => candidata.id === ancla);
    if (!seccion) return;
    const sinMovimiento = typeof matchMedia === 'function' && matchMedia(SIN_MOVIMIENTO).matches;
    marco.scrollTo({ top: this.posicionEnMarco(marco, seccion), behavior: sinMovimiento ? 'auto' : 'smooth' });
  }

  /** Solo se desplaza el marco: `scrollIntoView` movería también la página del editor. Respeta el `scroll-margin-top` de la sección. */
  private posicionEnMarco(marco: HTMLElement, seccion: HTMLElement): number {
    const margenSuperior = parseFloat(getComputedStyle(seccion).scrollMarginTop) || 0;
    return seccion.getBoundingClientRect().top - marco.getBoundingClientRect().top + marco.scrollTop - margenSuperior;
  }

  private medir(): void {
    const lienzo = this.lienzo().nativeElement;
    const estilo = getComputedStyle(lienzo);
    this.anchoDisponible.set(lienzo.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight));
    const marco = this.marco().nativeElement;
    this.anchoBarra.set(marco.offsetWidth - marco.clientWidth);
  }
}
