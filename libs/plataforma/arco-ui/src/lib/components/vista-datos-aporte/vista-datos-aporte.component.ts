import { Component, computed, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TablaComponent, type CambioPagina } from '@vitrina/shared/ui';
import { MENSAJES_DATOS_APORTE } from '../../models/mensajes-arco';
import { vistaDeAporte, type FilaAporte } from '../../utils/datos-aporte';

/** El aporte AUD puede traer 5 000 accesos (spec 65): la tabla pagina en el cliente. */
const FILAS_POR_PAGINA = 50;
const TAMANOS_PAGINA: readonly number[] = [FILAS_POR_PAGINA];

/** Datos de un aporte como listas y tablas legibles, sin pantalla por aportante (spec 67). Se anida para objetos dentro de objetos. */
@Component({
  selector: 'vit-vista-datos-aporte',
  imports: [MatIconModule, TablaComponent],
  templateUrl: './vista-datos-aporte.component.html',
  host: { class: 'flex flex-col gap-4' },
})
export class VistaDatosAporteComponent {
  readonly datos = input.required<Record<string, unknown>>();

  protected readonly mensajes = MENSAJES_DATOS_APORTE;
  protected readonly tamanosPagina = TAMANOS_PAGINA;
  protected readonly vista = computed(() => vistaDeAporte(this.datos()));
  /** Página visible de cada tabla, por clave; sin entrada, la primera. */
  private readonly paginas = signal<ReadonlyMap<string, number>>(new Map());

  protected paginaDe(clave: string): number {
    return this.paginas().get(clave) ?? 0;
  }

  protected filasVisibles(clave: string, filas: readonly FilaAporte[]): readonly FilaAporte[] {
    const inicio = this.paginaDe(clave) * FILAS_POR_PAGINA;
    return filas.slice(inicio, inicio + FILAS_POR_PAGINA);
  }

  protected cambiarPagina(clave: string, { indice }: CambioPagina): void {
    this.paginas.update((paginas) => new Map(paginas).set(clave, indice));
  }
}
