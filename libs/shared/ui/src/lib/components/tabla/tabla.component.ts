import { BreakpointObserver } from '@angular/cdk/layout';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, contentChild, contentChildren, inject, input, linkedSignal, output, signal, type TemplateRef } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorIntl, MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatSortModule, type Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { map } from 'rxjs';
import { AccionesFilaDirective } from '../../directives/acciones-fila.directive';
import { CeldaTablaDirective, type ContextoCeldaTabla } from '../../directives/celda-tabla.directive';
import { RedimensionarColumnaDirective } from '../../directives/redimensionar-columna.directive';
import type { CambioOrden, CambioPagina, ColumnaTabla, RolMovil } from '../../models/columna-tabla';
import { MENSAJES_UI } from '../../models/mensajes-ui';
import { PaginadorEnEspanol } from '../../services/paginador-en-espanol.service';
import { anchosDeColumnasVigentes, estiloDeAnchoColumna, type EstiloAnchoColumna } from '../../utils/ancho-columna';
import { ordenarFilas } from '../../utils/ordenar-filas';
import { TAMANOS_PAGINA } from '../../utils/tamano-pagina';
import { CargandoComponent } from '../cargando/cargando.component';
import { ChipEstadoComponent } from '../chip-estado/chip-estado.component';
import { EstadoVacioComponent } from '../estado-vacio/estado-vacio.component';

export const COLUMNA_ACCIONES = 'acciones';
export const BREAKPOINT_MOVIL = '(max-width: 599.98px)';

/**
 * Tabla con paginación del lado del servidor: recibe la página actual y el total, y emite los cambios. El clic en
 * un encabezado ordena las filas de la página según el tipo de dato; con `ordenEnServidor`, solo emite el orden
 * para que lo pida quien consume. En celular se pinta como lista, en el mismo orden.
 */
@Component({
  selector: 'vit-tabla',
  imports: [NgTemplateOutlet, MatIconModule, MatTableModule, MatSortModule, MatPaginatorModule, CargandoComponent, ChipEstadoComponent, EstadoVacioComponent, RedimensionarColumnaDirective],
  providers: [{ provide: MatPaginatorIntl, useClass: PaginadorEnEspanol }],
  templateUrl: './tabla.component.html',
})
export class TablaComponent<Fila extends object> {
  readonly columnas = input.required<ColumnaTabla<Fila>[]>();
  readonly filas = input.required<readonly Fila[]>();
  readonly total = input.required<number>();
  readonly cargando = input<boolean>(false);
  /** Lo fija quien consume, p. ej. a 0 al cambiar un filtro, para que el paginador no quede desfasado del servidor. */
  readonly indicePagina = input<number>(0);
  readonly tamanosPagina = input<readonly number[]>(TAMANOS_PAGINA);
  /** Tamaño elegido, p. ej. el de la URL; sin él, la primera opción. */
  readonly tamanoPagina = input<number | undefined>(undefined);
  readonly textoVacio = input<string>(MENSAJES_UI.sinRegistros);
  /** La API ordena: la tabla no reordena las filas y solo habilita las columnas con `ordenable: true`. */
  readonly ordenEnServidor = input<boolean>(false);
  readonly pagina = output<CambioPagina>();
  readonly orden = output<CambioOrden>();

  protected readonly accionesFila = contentChild<AccionesFilaDirective<Fila>>(AccionesFilaDirective);
  private readonly celdas = contentChildren<CeldaTablaDirective<Fila>>(CeldaTablaDirective);
  private readonly plantillasCelda = computed(() => new Map(this.celdas().map((celda) => [celda.clave(), celda.plantilla])));
  protected readonly tituloAcciones = MENSAJES_UI.acciones;
  protected readonly columnaAcciones = COLUMNA_ACCIONES;
  protected readonly esMovil = toSignal(
    inject(BreakpointObserver)
      .observe(BREAKPOINT_MOVIL)
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );
  protected readonly tamanoActual = computed(() => this.tamanoPagina() ?? this.tamanosPagina()[0]);
  protected readonly columnaInicio = computed(() => this.columnaConRol('inicio'));
  protected readonly columnaTitulo = computed(() => this.columnaConRol('titulo'));
  protected readonly columnaEstado = computed(() => this.columnaConRol('estado'));
  protected readonly columnasDetalle = computed(() => this.columnas().filter((columna) => columna.movil === 'detalle'));
  protected readonly columnasVisibles = computed(() => {
    const claves: string[] = this.columnas().map((columna) => columna.clave);
    return this.accionesFila() ? [...claves, COLUMNA_ACCIONES] : claves;
  });
  /** Anchos elegidos con el asa del encabezado, por clave de columna: duran mientras la pantalla siga abierta. */
  private readonly anchosColumnas = linkedSignal<ColumnaTabla<Fila>[], ReadonlyMap<string, number>>({
    source: this.columnas,
    computation: (columnas, previo) => anchosDeColumnasVigentes(previo?.value ?? new Map(), columnas.map((columna) => columna.clave)),
  });
  private readonly estilosColumnas = computed(() => new Map([...this.anchosColumnas()].map(([clave, ancho]) => [clave, estiloDeAnchoColumna(ancho)])));
  /** Se conserva al cambiar de página: la página nueva llega ya ordenada. */
  private readonly ordenActual = signal<CambioOrden>({ clave: '', direccion: '' });
  protected readonly filasVisibles = computed(() => this.filasEnOrden());

  private filasEnOrden(): readonly Fila[] {
    const { clave, direccion } = this.ordenActual();
    const columna = this.columnas().find((candidata) => candidata.clave === clave);
    if (this.ordenEnServidor() || !direccion || !columna || !this.esOrdenable(columna)) return this.filas();
    const valorDe = columna.valorOrden ?? ((fila: Fila) => fila[columna.clave]);
    return ordenarFilas(this.filas(), valorDe, direccion);
  }

  protected esOrdenable(columna: ColumnaTabla<Fila>): boolean {
    return this.ordenEnServidor() ? columna.ordenable === true : columna.ordenable !== false;
  }

  private columnaConRol(rol: RolMovil): ColumnaTabla<Fila> | undefined {
    return this.columnas().find((columna) => columna.movil === rol);
  }

  protected plantillaDe(clave: string): TemplateRef<ContextoCeldaTabla<Fila>> | undefined {
    return this.plantillasCelda().get(clave);
  }

  protected valorDe(fila: Fila, clave: keyof Fila): unknown {
    return fila[clave];
  }

  protected textoDe(fila: Fila, clave: keyof Fila): string {
    return String(fila[clave]);
  }

  /** Solo las celdas de texto llevan `title`: lo que se corta con «…» se lee al pasar el mouse. */
  protected tituloDe(fila: Fila, columna: ColumnaTabla<Fila>): string | null {
    const esTexto = !this.plantillaDe(columna.clave) && !columna.tono && !columna.icono?.(fila);
    const texto = String(fila[columna.clave] ?? '');
    return esTexto && texto ? texto : null;
  }

  protected anchoDe(clave: string): number | null {
    return this.anchosColumnas().get(clave) ?? null;
  }

  protected estiloDe(clave: string): EstiloAnchoColumna | null {
    return this.estilosColumnas().get(clave) ?? null;
  }

  protected fijarAncho(clave: string, ancho: number): void {
    this.anchosColumnas.update((anchos) => new Map(anchos).set(clave, ancho));
  }

  protected cambiarPagina(evento: PageEvent): void {
    this.pagina.emit({ indice: evento.pageIndex, tamano: evento.pageSize });
  }

  protected cambiarOrden(evento: Sort): void {
    const cambio: CambioOrden = { clave: evento.active, direccion: evento.direction };
    this.ordenActual.set(cambio);
    this.orden.emit(cambio);
  }
}
