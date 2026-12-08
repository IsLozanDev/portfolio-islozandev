import { computed, Directive, ElementRef, inject, input, output, signal } from '@angular/core';
import { MENSAJES_UI } from '../models/mensajes-ui';
import { ANCHO_MINIMO_COLUMNA, limitarAnchoColumna, PASO_ANCHO_COLUMNA } from '../utils/ancho-columna';

const BOTON_PRINCIPAL = 0;
const ERROR_FUERA_DE_TABLA = 'vitRedimensionarColumna va dentro del encabezado <th> de una tabla.';
const TABLA_A_SU_CONTENIDO: Partial<CSSStyleDeclaration> = { width: 'max-content', minWidth: '0' };
const COLUMNA_SIN_LIMITES: Partial<CSSStyleDeclaration> = { width: 'auto', minWidth: '0', maxWidth: 'none' };

interface Arrastre {
  idPuntero: number;
  inicioX: number;
  anchoInicial: number;
}

/**
 * Asa del borde derecho de un encabezado de tabla, como en Excel: arrastrarla o usar las flechas cambia el ancho de
 * la columna, y doble clic o Enter la ajusta al contenido visible. Solo emite el ancho; quien la usa lo aplica a la
 * columna. Vive dentro de `mat-sort-header`, que ordena con clic, Enter y Espacio: esos eventos no salen del asa.
 */
@Directive({
  selector: '[vitRedimensionarColumna]',
  host: {
    class: 'vit-asa-columna',
    role: 'separator',
    tabindex: '0',
    'aria-orientation': 'vertical',
    '[attr.aria-label]': 'etiqueta()',
    '[attr.aria-valuemin]': 'anchoMinimo',
    '[attr.aria-valuenow]': 'anchoVisible()',
    '[attr.aria-valuetext]': 'textoAncho()',
    '[class.vit-asa-activa]': 'arrastre() !== null',
    '(pointerdown)': 'empezarArrastre($event)',
    '(pointermove)': 'arrastrar($event)',
    '(pointerup)': 'terminarArrastre()',
    '(pointercancel)': 'terminarArrastre()',
    '(lostpointercapture)': 'terminarArrastre()',
    '(click)': '$event.stopPropagation()',
    '(dblclick)': 'autoajustar()',
    '(keydown)': 'alPresionarTecla($event)',
    '(focus)': 'medirAnchoVisible()',
  },
})
export class RedimensionarColumnaDirective {
  readonly tituloColumna = input.required<string>();
  /** Ancho elegido; sin él, la columna tiene el que le da la tabla. */
  readonly ancho = input<number | null>(null);
  readonly anchoCambiado = output<number>();

  private readonly asa: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly anchoMedido = signal<number | null>(null);
  private readonly accionesPorTecla = new Map<string, () => void>([
    ['ArrowLeft', () => this.cambiarAncho(-PASO_ANCHO_COLUMNA)],
    ['ArrowRight', () => this.cambiarAncho(PASO_ANCHO_COLUMNA)],
    ['Enter', () => this.autoajustar()],
    // Espacio no hace nada en el asa, pero ordenaría la columna si llegara a `mat-sort-header`.
    [' ', () => undefined],
  ]);
  protected readonly arrastre = signal<Arrastre | null>(null);
  protected readonly anchoMinimo = ANCHO_MINIMO_COLUMNA;
  protected readonly etiqueta = computed(() => MENSAJES_UI.anchoColumna(this.tituloColumna()));
  protected readonly anchoVisible = computed(() => this.ancho() ?? this.anchoMedido());
  protected readonly textoAncho = computed(() => {
    const ancho = this.anchoVisible();
    return ancho === null ? null : MENSAJES_UI.anchoEnPixeles(ancho);
  });

  empezarArrastre(evento: PointerEvent): void {
    if (evento.button !== BOTON_PRINCIPAL) return;
    evento.preventDefault();
    this.asa.setPointerCapture(evento.pointerId);
    this.arrastre.set({ idPuntero: evento.pointerId, inicioX: evento.clientX, anchoInicial: this.medirEncabezado() });
  }

  arrastrar(evento: PointerEvent): void {
    const arrastre = this.arrastre();
    if (!arrastre || arrastre.idPuntero !== evento.pointerId) return;
    this.anchoCambiado.emit(limitarAnchoColumna(arrastre.anchoInicial + evento.clientX - arrastre.inicioX));
  }

  terminarArrastre(): void {
    this.arrastre.set(null);
  }

  autoajustar(): void {
    this.anchoCambiado.emit(limitarAnchoColumna(this.medirAnchoDelContenido()));
  }

  alPresionarTecla(evento: KeyboardEvent): void {
    const accion = this.accionesPorTecla.get(evento.key);
    if (!accion) return;
    evento.preventDefault();
    evento.stopPropagation();
    accion();
  }

  medirAnchoVisible(): void {
    this.anchoMedido.set(Math.round(this.medirEncabezado()));
  }

  private cambiarAncho(pixeles: number): void {
    this.anchoCambiado.emit(limitarAnchoColumna(this.medirEncabezado() + pixeles));
  }

  private medirEncabezado(): number {
    return this.ancestro('th').getBoundingClientRect().width;
  }

  /**
   * Como el autoajuste de Excel: suelta la columna, deja la tabla al ancho que pide su contenido (`max-content`) y
   * mide el encabezado. Los estilos se restauran en el mismo turno, antes de que el navegador pinte.
   */
  private medirAnchoDelContenido(): number {
    const tabla = this.ancestro('table');
    const encabezado = this.ancestro('th');
    const celdas = Array.from(tabla.rows).flatMap((fila) => fila.cells.item(encabezado.cellIndex) ?? []);
    const elementos: HTMLElement[] = [tabla, ...celdas];
    const estilosPrevios = elementos.map((elemento) => elemento.style.cssText);
    Object.assign(tabla.style, TABLA_A_SU_CONTENIDO);
    celdas.forEach((celda) => Object.assign(celda.style, COLUMNA_SIN_LIMITES));
    const ancho = encabezado.getBoundingClientRect().width;
    elementos.forEach((elemento, indice) => {
      elemento.style.cssText = estilosPrevios[indice];
    });
    return ancho;
  }

  private ancestro<Etiqueta extends 'th' | 'table'>(etiqueta: Etiqueta): HTMLElementTagNameMap[Etiqueta] {
    const elemento = this.asa.closest(etiqueta);
    if (!elemento) throw new Error(ERROR_FUERA_DE_TABLA);
    return elemento;
  }
}
