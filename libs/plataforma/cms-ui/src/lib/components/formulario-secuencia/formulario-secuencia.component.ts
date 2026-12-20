import { Component, computed, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { GrupoPlegableComponent, SeccionPlegableComponent } from '@vitrina/shared/ui';
import { MENSAJES_FORMULARIO_BLOQUE, textoCuentaLista } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { grupoCapa, LIMITES_BLOQUE, type FormularioSecuencia } from '../../utils/formularios-bloque';
import { ListaEditable } from '../../utils/lista-editable';
import { resumenDeItem, tituloDeItem } from '../../utils/resumen-item';
import { BotonesItemComponent } from '../botones-item/botones-item.component';
import { CampoImagenComponent } from '../campo-imagen/campo-imagen.component';
import { MiniaturaItemComponent } from '../miniatura-item/miniatura-item.component';

/** Formulario del bloque «Secuencia por pasos» (84c): imagen base y de 2 a 6 capas, cada una con su paso. */
@Component({
  selector: 'vit-formulario-secuencia',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MensajeBloquePipe,
    BotonesItemComponent,
    CampoImagenComponent,
    GrupoPlegableComponent,
    SeccionPlegableComponent,
    MiniaturaItemComponent,
  ],
  templateUrl: './formulario-secuencia.component.html',
})
export class FormularioSecuenciaComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioSecuencia });
  readonly paginaId = input.required<string>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
  protected readonly lista = new ListaEditable(() => this.grupo().controls.capas, () => grupoCapa(), LIMITES_BLOQUE.capasMaximas);
  protected readonly cuenta = computed(() => textoCuentaLista(this.mensajes.capas, this.lista.controles().length, this.lista.maximo));
  protected readonly faltanCapas = computed(() => this.lista.controles().length < LIMITES_BLOQUE.capasMinimas);

  protected titulo(indice: number): string {
    return tituloDeItem(this.mensajes.capa, indice);
  }

  protected resumen(valor: Record<string, unknown>): string {
    return resumenDeItem('capa', valor);
  }
}
