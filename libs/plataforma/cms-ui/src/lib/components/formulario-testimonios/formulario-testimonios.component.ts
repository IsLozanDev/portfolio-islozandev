import { Component, computed, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { GrupoPlegableComponent, SeccionPlegableComponent } from '@vitrina/shared/ui';
import { CampoAnimacionComponent } from '../campo-animacion/campo-animacion.component';
import { MENSAJES_FORMULARIO_BLOQUE, textoCuentaLista } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { grupoTestimonio, LIMITES_BLOQUE, type FormularioTestimonios } from '../../utils/formularios-bloque';
import { ListaEditable } from '../../utils/lista-editable';
import { resumenDeItem, tituloDeItem } from '../../utils/resumen-item';
import { BotonesItemComponent } from '../botones-item/botones-item.component';
import { CampoImagenComponent } from '../campo-imagen/campo-imagen.component';
import { MiniaturaItemComponent } from '../miniatura-item/miniatura-item.component';

/** Formulario del bloque «Testimonios»: hasta 12, con autor, cita y foto opcional. */
@Component({
  selector: 'vit-formulario-testimonios',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MensajeBloquePipe,
    BotonesItemComponent,
    CampoImagenComponent,
    CampoAnimacionComponent,
    GrupoPlegableComponent,
    SeccionPlegableComponent,
    MiniaturaItemComponent,
  ],
  templateUrl: './formulario-testimonios.component.html',
})
export class FormularioTestimoniosComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioTestimonios });
  readonly paginaId = input.required<string>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
  protected readonly lista = new ListaEditable(() => this.grupo().controls.items, () => grupoTestimonio(), LIMITES_BLOQUE.itemsMaximos);
  protected readonly cuenta = computed(() => textoCuentaLista(this.mensajes.testimonios, this.lista.controles().length, this.lista.maximo));

  protected titulo(indice: number): string {
    return tituloDeItem(this.mensajes.testimonio, indice);
  }

  protected resumen(valor: Record<string, unknown>): string {
    return resumenDeItem('testimonio', valor);
  }
}
