import { computed, signal } from '@angular/core';
import type { AbstractControl, FormArray } from '@angular/forms';
import { moverEnLista } from './formularios-bloque';

/**
 * Una lista interna de un bloque (imágenes, servicios, testimonios) con «Agregar», «Quitar», «Subir» y «Bajar».
 * Los cambios de un `FormArray` no son signals: `version` hace que lo que depende de la lista se vuelva a leer.
 */
export class ListaEditable<Control extends AbstractControl> {
  private readonly version = signal(0);

  /** Copia: `FormArray` cambia su arreglo en el lugar y un computed con la misma referencia no avisaría. */
  readonly controles = computed(() => {
    this.version();
    return [...this.lista().controls];
  });
  readonly completa = computed(() => this.controles().length >= this.maximo);

  constructor(
    private readonly lista: () => FormArray<Control>,
    private readonly crear: () => Control,
    readonly maximo: number,
  ) {}

  agregar(): void {
    if (this.completa()) return;
    this.lista().push(this.crear());
    this.avisarCambio();
  }

  quitar(indice: number): void {
    this.lista().removeAt(indice);
    this.avisarCambio();
  }

  mover(desde: number, hasta: number): void {
    moverEnLista(this.lista(), desde, hasta);
    this.avisarCambio();
  }

  private avisarCambio(): void {
    this.lista().markAsTouched();
    this.version.update((version) => version + 1);
  }
}
