import { Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, type FormControl } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { mensajeDeValidacion } from '@vitrina/shared/ui';
import { map, startWith, switchMap } from 'rxjs';
import { MENSAJES_CAMPO_ANCLA } from '../../models/mensajes-pagina';
import { ANCLA_MAXIMA, ERROR_ANCLA_FORMATO, ERROR_ANCLA_REPETIDA } from '../../utils/validar-ancla';

/** Campo «Ancla (opcional)» del panel de bloque (84d), con prefijo `#`. */
@Component({
  selector: 'vit-campo-ancla',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule],
  templateUrl: './campo-ancla.component.html',
})
export class CampoAnclaComponent {
  readonly control = input.required<FormControl<string>>();

  protected readonly mensajes = MENSAJES_CAMPO_ANCLA;
  protected readonly maximo = ANCLA_MAXIMA;

  private readonly errores = toSignal(
    toObservable(this.control).pipe(switchMap((control) => control.statusChanges.pipe(startWith(null), map(() => control.errors)))),
    { initialValue: null },
  );

  protected readonly mensajeError = computed(() => {
    const errores = this.errores();
    if (errores?.[ERROR_ANCLA_REPETIDA]) return this.mensajes.repetida(errores[ERROR_ANCLA_REPETIDA] as string);
    if (errores?.[ERROR_ANCLA_FORMATO]) return this.mensajes.formato;
    return mensajeDeValidacion(errores);
  });
}
