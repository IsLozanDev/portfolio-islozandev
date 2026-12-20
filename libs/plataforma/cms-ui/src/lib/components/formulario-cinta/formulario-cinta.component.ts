import { Component, computed, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MENSAJES_FORMULARIO_BLOQUE, textoCuentaLista } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { controlFrase, LIMITES_BLOQUE, type FormularioCinta } from '../../utils/formularios-bloque';
import { ListaEditable } from '../../utils/lista-editable';
import { BotonesItemComponent } from '../botones-item/botones-item.component';

/** Formulario del bloque «Cinta de frases» (84c): de 2 a 8 frases cortas. */
@Component({
  selector: 'vit-formulario-cinta',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MensajeBloquePipe, BotonesItemComponent],
  templateUrl: './formulario-cinta.component.html',
})
export class FormularioCintaComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioCinta });

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
  protected readonly lista = new ListaEditable(() => this.grupo().controls.frases, () => controlFrase(), LIMITES_BLOQUE.frasesMaximas);
  protected readonly cuenta = computed(() => textoCuentaLista(this.mensajes.frases, this.lista.controles().length, this.lista.maximo));
  protected readonly faltanFrases = computed(() => this.lista.controles().length < LIMITES_BLOQUE.frasesMinimas);
}
