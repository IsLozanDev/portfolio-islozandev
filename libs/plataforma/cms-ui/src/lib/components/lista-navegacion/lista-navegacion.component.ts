import { CdkDrag, CdkDragHandle, CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, type FormArray } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { map, startWith, switchMap } from 'rxjs';
import { estaPublicada, LIMITES_MARCO, type PaginaEnlazable } from '../../models/marco';
import { textoCuentaLista } from '../../models/mensajes-pagina';
import { MENSAJES_MARCO } from '../../models/mensajes-sitio';
import { MensajeMarcoPipe } from '../../pipes/mensaje-marco.pipe';
import { grupoEnlaceNavegacion, TODA_LA_PAGINA, type GrupoEnlaceNavegacion } from '../../utils/formulario-marco';
import { ListaEditable } from '../../utils/lista-editable';
import { BotonesItemComponent } from '../botones-item/botones-item.component';

interface OpcionSeccion {
  ancla: string;
  texto: string;
  ocupada: boolean;
}

interface FilaNavegacion {
  grupo: GrupoEnlaceNavegacion;
  pagina: PaginaEnlazable | null;
  secciones: OpcionSeccion[];
  /** Los pares página y sección elegidos en los demás enlaces. */
  otrosElegidos: readonly string[];
  anclaInexistente: boolean;
  noPublicada: boolean;
}

function claveDe(paginaId: string, ancla: string): string {
  return `${paginaId}#${ancla}`;
}

/**
 * Los enlaces de la cabecera en orden: página, sección y texto del enlace. Se reordenan arrastrando o con
 * «Subir» y «Bajar»; un par página y sección ya elegido en otro enlace no se ofrece.
 */
@Component({
  selector: 'vit-lista-navegacion',
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MensajeMarcoPipe,
    BotonesItemComponent,
  ],
  templateUrl: './lista-navegacion.component.html',
  styleUrl: './lista-navegacion.component.css',
})
export class ListaNavegacionComponent {
  readonly enlaces = input.required<FormArray<GrupoEnlaceNavegacion>>();
  readonly paginas = input.required<readonly PaginaEnlazable[]>();
  readonly editable = input(false);

  protected readonly mensajes = MENSAJES_MARCO;
  protected readonly todaLaPagina = TODA_LA_PAGINA;
  protected readonly maximoEtiqueta = LIMITES_MARCO.etiqueta;
  protected readonly lista = new ListaEditable(() => this.enlaces(), grupoEnlaceNavegacion, LIMITES_MARCO.navegacion);
  protected readonly cuenta = computed(() => textoCuentaLista(this.mensajes.navegacion, this.lista.controles().length, this.lista.maximo));

  private readonly valores = toSignal(
    toObservable(this.enlaces).pipe(switchMap((enlaces) => enlaces.valueChanges.pipe(startWith(null), map(() => enlaces.getRawValue())))),
    { initialValue: [] },
  );

  protected readonly filas = computed((): FilaNavegacion[] => {
    this.valores();
    const controles = this.lista.controles();
    const elegidos = controles.map((grupo) => claveDe(grupo.controls.pagina_id.value, grupo.controls.ancla.value));
    return controles.map((grupo, indice) => this.filaDe(grupo, elegidos.filter((_, otro) => otro !== indice)));
  });

  /** Una página se ofrece mientras le quede la página entera o alguna sección sin elegir en otro enlace. */
  protected paginaOcupada(pagina: PaginaEnlazable, fila: FilaNavegacion): boolean {
    return [TODA_LA_PAGINA, ...pagina.anclas.map((ancla) => ancla.ancla)].every((ancla) => fila.otrosElegidos.includes(claveDe(pagina.id, ancla)));
  }

  protected cambiarPagina(grupo: GrupoEnlaceNavegacion): void {
    grupo.controls.ancla.setValue(TODA_LA_PAGINA);
    grupo.controls.etiqueta.updateValueAndValidity();
  }

  protected cambiarSeccion(grupo: GrupoEnlaceNavegacion): void {
    grupo.controls.etiqueta.markAsTouched();
    grupo.controls.etiqueta.updateValueAndValidity();
  }

  protected soltar(evento: CdkDragDrop<unknown>): void {
    this.lista.mover(evento.previousIndex, evento.currentIndex);
  }

  private filaDe(grupo: GrupoEnlaceNavegacion, otrosElegidos: readonly string[]): FilaNavegacion {
    const paginaId = grupo.controls.pagina_id.value;
    const ancla = grupo.controls.ancla.value;
    const pagina = this.paginas().find((candidata) => candidata.id === paginaId) ?? null;
    const secciones = (pagina?.anclas ?? []).map((seccion) => ({
      ancla: seccion.ancla,
      texto: seccion.titulo ? `${seccion.tipo} · ${seccion.titulo}` : seccion.tipo,
      ocupada: otrosElegidos.includes(claveDe(paginaId, seccion.ancla)),
    }));
    const anclaInexistente = !!pagina && ancla !== TODA_LA_PAGINA && !secciones.some((seccion) => seccion.ancla === ancla);
    return { grupo, pagina, secciones, otrosElegidos, anclaInexistente, noPublicada: !!pagina && !estaPublicada(pagina) };
  }
}
