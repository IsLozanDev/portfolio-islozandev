import { CdkDrag, CdkDragHandle, CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, computed, effect, ElementRef, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { BloquePagina } from '@vitrina/plataforma/cms-render';
import { EstadoVacioComponent } from '@vitrina/shared/ui';
import { presentacionDe, type PresentacionBloque } from '../../models/catalogo-bloques';
import { MENSAJES_LISTA_BLOQUES, textoCuentaBloques } from '../../models/mensajes-pagina';
import type { ErrorDeBloque } from '../../services/borrador-pagina.service';
import { resumirBloque, tieneMovimiento } from '../../utils/resumen-bloque';

const ATRIBUTO_BLOQUE = 'data-bloque-id';

export interface MovimientoBloque {
  desde: number;
  hasta: number;
}

interface FilaBloque extends PresentacionBloque {
  id: string;
  /** El resumen del contenido o, si la API lo rechazó, su motivo. */
  detalle: string;
  conError: boolean;
  conMovimiento: boolean;
  /** La sección a la que puede bajar la navegación del sitio (84d). */
  ancla: string | null;
}

/** Columna «Bloques» del editor (spec 84b): orden con arrastre o con «Subir» y «Bajar». */
@Component({
  selector: 'vit-lista-bloques',
  imports: [CdkDropList, CdkDrag, CdkDragHandle, MatButtonModule, MatIconModule, EstadoVacioComponent],
  templateUrl: './lista-bloques.component.html',
  styleUrl: './lista-bloques.component.css',
})
export class ListaBloquesComponent {
  readonly bloques = input.required<readonly BloquePagina[]>();
  readonly maximo = input.required<number>();
  /** Código → nombre de los tipos del producto. */
  readonly nombresDinamicos = input<Readonly<Record<string, string>>>({});
  readonly errorDeBloque = input<ErrorDeBloque | null>(null);
  readonly editable = input(false);
  /** El bloque elegido en la vista previa: se resalta y se lleva a la vista. */
  readonly seleccionadoId = input<string | null>(null);

  readonly mover = output<MovimientoBloque>();
  readonly editar = output<number>();
  readonly quitar = output<number>();
  readonly agregar = output<void>();

  protected readonly mensajes = MENSAJES_LISTA_BLOQUES;
  protected readonly filas = computed(() => this.bloques().map((bloque) => this.filaDe(bloque)));
  protected readonly cuenta = computed(() => textoCuentaBloques(this.bloques().length, this.maximo()));
  protected readonly completo = computed(() => this.bloques().length >= this.maximo());

  constructor() {
    const elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect(() => {
      const bloqueId = this.seleccionadoId();
      if (bloqueId) elemento.querySelector(`[${ATRIBUTO_BLOQUE}="${bloqueId}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    });
  }

  protected soltar(evento: CdkDragDrop<unknown>): void {
    if (evento.previousIndex !== evento.currentIndex) this.mover.emit({ desde: evento.previousIndex, hasta: evento.currentIndex });
  }

  protected subir(indice: number): void {
    this.mover.emit({ desde: indice, hasta: indice - 1 });
  }

  protected bajar(indice: number): void {
    this.mover.emit({ desde: indice, hasta: indice + 1 });
  }

  private filaDe(bloque: BloquePagina): FilaBloque {
    const error = this.errorDeBloque();
    const conError = error?.bloqueId === bloque.id;
    return {
      id: bloque.id,
      ...presentacionDe(bloque.tipo, this.nombresDinamicos()),
      detalle: conError ? error.mensaje : resumirBloque(bloque),
      conError,
      conMovimiento: tieneMovimiento(bloque),
      ancla: bloque.ancla ?? null,
    };
  }
}
