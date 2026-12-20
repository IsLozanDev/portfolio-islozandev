import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { MILISEGUNDOS_POR_MINUTO } from '../models/plazo-incidente';

/**
 * La hora actual, que cambia cada minuto: un solo temporizador para todos los chips de plazo de la lista y el
 * detalle. El chip es una ayuda visual: el estado de plazo que vale es el de la API.
 */
@Injectable({ providedIn: 'root' })
export class RelojMinutoService {
  private readonly actual = signal(new Date());
  readonly ahora = this.actual.asReadonly();

  constructor() {
    const temporizador = setInterval(() => this.actual.set(new Date()), MILISEGUNDOS_POR_MINUTO);
    inject(DestroyRef).onDestroy(() => clearInterval(temporizador));
  }
}
