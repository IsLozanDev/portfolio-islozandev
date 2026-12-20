import { computed, effect, signal } from '@angular/core';
import type { AbstractControl, FormArray } from '@angular/forms';
import { moverEnLista } from './formularios-bloque';

/**
 * Una lista interna de un bloque (imágenes, servicios, testimonios) con «Agregar», «Quitar», «Subir» y «Bajar».
 * Los cambios de un `FormArray` no son signals: `version` hace que lo que depende de la lista se vuelva a leer.
 * También lleva qué ítems están expandidos (84e): los que ya existen arrancan contraídos, el nuevo se abre y uno
 * inválido y tocado (por ejemplo, después de «Aceptar») se expande solo. Se construye en un contexto de inyección.
 */
export class ListaEditable<Control extends AbstractControl> {
  private readonly version = signal(0);
  private readonly expandidos = signal<ReadonlySet<AbstractControl>>(new Set());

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
  ) {
    // Desde la raíz: «Aceptar» toca los controles con `onlySelf` y solo la raíz avisa el envío del formulario.
    effect((alLimpiar) => {
      const suscripcion = this.lista().root.events.subscribe(() => this.expandirConError());
      alLimpiar(() => suscripcion.unsubscribe());
    });
  }

  agregar(): void {
    if (this.completa()) return;
    const nuevo = this.crear();
    this.lista().push(nuevo);
    this.cambiarExpandido(nuevo, true);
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

  estaExpandido(control: AbstractControl): boolean {
    return this.expandidos().has(control);
  }

  cambiarExpandido(control: AbstractControl, expandido: boolean): void {
    this.expandidos.update((actuales) => {
      const siguientes = new Set(actuales);
      if (expandido) siguientes.add(control);
      else siguientes.delete(control);
      return siguientes;
    });
  }

  private expandirConError(): void {
    const conError = this.lista().controls.filter((control) => control.invalid && control.touched && !this.estaExpandido(control));
    if (conError.length === 0) return;
    this.expandidos.update((actuales) => new Set([...actuales, ...conError]));
  }

  private avisarCambio(): void {
    this.lista().markAsTouched();
    this.version.update((version) => version + 1);
  }
}
