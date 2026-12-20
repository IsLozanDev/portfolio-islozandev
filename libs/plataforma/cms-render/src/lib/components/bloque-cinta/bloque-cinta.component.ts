import { Component, input } from '@angular/core';
import type { ContenidoCinta } from '../../models/bloque';

/** Copias ocultas que siguen a las frases para que la franja nunca quede vacía al correrse. */
const COPIAS_DE_RELLENO = [1, 2, 3];
const TRAMOS_DE_LA_PISTA = COPIAS_DE_RELLENO.length + 1;

/**
 * Franja de frases que avanza de lado con el desplazamiento (84c), nunca sola: así no necesita control de pausa
 * (WCAG 2.2.2). Sin movimiento, las frases van en una fila que se acomoda al ancho.
 */
@Component({
  selector: 'cms-bloque-cinta',
  templateUrl: './bloque-cinta.component.html',
  styleUrl: './bloque-cinta.component.css',
  host: { '[style.--cms-tramos-cinta]': 'tramos' },
})
export class BloqueCintaComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoCinta });

  protected readonly copias = COPIAS_DE_RELLENO;
  protected readonly tramos = TRAMOS_DE_LA_PISTA;
}
