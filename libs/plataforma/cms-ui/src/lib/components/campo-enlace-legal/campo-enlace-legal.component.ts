import { Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { startWith, switchMap } from 'rxjs';
import { LIMITES_MARCO, type PaginaEnlazable } from '../../models/marco';
import { MENSAJES_MARCO } from '../../models/mensajes-sitio';
import { MensajeMarcoPipe } from '../../pipes/mensaje-marco.pipe';
import { OPCION_OTRA_DIRECCION, OPCION_SIN_ENLACE, type GrupoEnlaceLegal } from '../../utils/formulario-marco';

/** Un enlace legal: «Sin enlace», una página del sitio u «Otra dirección», que muestra el campo de URL. */
@Component({
  selector: 'vit-campo-enlace-legal',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MensajeMarcoPipe],
  templateUrl: './campo-enlace-legal.component.html',
})
export class CampoEnlaceLegalComponent {
  readonly grupo = input.required<GrupoEnlaceLegal>();
  readonly tipo = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly paginas = input.required<readonly PaginaEnlazable[]>();
  readonly ayuda = input<string | null>(null);

  protected readonly mensajes = MENSAJES_MARCO;
  protected readonly sinEnlace = OPCION_SIN_ENLACE;
  protected readonly otraDireccion = OPCION_OTRA_DIRECCION;
  protected readonly maximoUrl = LIMITES_MARCO.urlLegal;

  private readonly opcion = toSignal(
    toObservable(this.grupo).pipe(switchMap((grupo) => grupo.controls.opcion.valueChanges.pipe(startWith(grupo.controls.opcion.value)))),
    { initialValue: OPCION_SIN_ENLACE },
  );
  protected readonly conUrl = computed(() => this.opcion() === OPCION_OTRA_DIRECCION);

  /** La URL se valida según la opción: al cambiarla se vuelve a validar. */
  protected revalidarUrl(): void {
    this.grupo().controls.url.updateValueAndValidity();
  }
}
