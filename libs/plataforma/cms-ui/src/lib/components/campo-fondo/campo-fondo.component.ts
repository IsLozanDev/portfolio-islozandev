import { Component, computed, effect, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { esColorValido, textoLegibleSobre, type FondoMarca } from '@vitrina/plataforma/cms-render';
import { MENSAJES_APARIENCIA } from '../../models/mensajes-pagina';
import {
  colorDeMuestra,
  elegirOpcionFondo,
  FONDO_OTRO,
  OPCIONES_FONDO,
  type ColoresMarca,
  type GrupoFondo,
  type OpcionFondo,
} from '../../utils/fondo-bloque';
import { CampoColorComponent } from '../campo-color/campo-color.component';

interface Muestra {
  opcion: OpcionFondo;
  nombre: string;
  /** Sin color: «Otro» todavía sin elegir. */
  color: string | null;
  colorIcono: string | null;
  elegida: boolean;
}

/** Varios paneles pueden abrirse en una sesión: cada grupo de radios necesita su `name`. */
let siguienteGrupo = 0;

/**
 * Campo «Fondo» del grupo «Apariencia» (84e): cinco muestras de radio, las cuatro de la marca con sus colores reales
 * y «Otro», que muestra el selector de color.
 */
@Component({
  selector: 'vit-campo-fondo',
  imports: [MatIconModule, CampoColorComponent],
  templateUrl: './campo-fondo.component.html',
  styleUrl: './campo-fondo.component.css',
})
export class CampoFondoComponent {
  readonly grupo = input.required<GrupoFondo>();
  readonly colores = input.required<ColoresMarca>();
  /** El que usa el bloque si no se elige otro. */
  readonly fondoDelTipo = input.required<FondoMarca>();

  protected readonly mensajes = MENSAJES_APARIENCIA;
  protected readonly nombreGrupo = `fondo-${siguienteGrupo++}`;
  protected readonly ayudaTipo = computed(() => this.mensajes.ayudaTipo(this.mensajes.muestras[this.fondoDelTipo()]));

  private readonly opcion = signal<OpcionFondo | null>(null);
  private readonly color = signal('');

  protected readonly conOtro = computed(() => this.opcion() === FONDO_OTRO);
  protected readonly muestras = computed(() => OPCIONES_FONDO.map((opcion) => this.muestra(opcion)));

  constructor() {
    effect((alLimpiar) => {
      const { opcion, color } = this.grupo().controls;
      const actualizar = () => {
        this.opcion.set(opcion.value);
        this.color.set(color.value);
      };
      actualizar();
      const suscripciones = [opcion.valueChanges.subscribe(actualizar), color.valueChanges.subscribe(actualizar)];
      alLimpiar(() => suscripciones.forEach((suscripcion) => suscripcion.unsubscribe()));
    });
  }

  protected elegir(opcion: OpcionFondo): void {
    elegirOpcionFondo(this.grupo(), opcion, this.colores());
  }

  private muestra(opcion: OpcionFondo): Muestra {
    const elegida = this.opcion() === opcion;
    const color = this.colorDe(opcion, elegida);
    return { opcion, nombre: this.mensajes.muestras[opcion], color, colorIcono: color ? textoLegibleSobre(color) : null, elegida };
  }

  private colorDe(opcion: OpcionFondo, elegida: boolean): string | null {
    if (opcion !== FONDO_OTRO) return colorDeMuestra(opcion, this.colores());
    const color = this.color();
    return elegida && esColorValido(color) ? color : null;
  }
}
