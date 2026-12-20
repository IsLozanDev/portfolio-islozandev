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
import { grupoServicio, LIMITES_BLOQUE, type FormularioServicios } from '../../utils/formularios-bloque';
import { ListaEditable } from '../../utils/lista-editable';
import { resumenDeItem, tituloDeItem } from '../../utils/resumen-item';
import { BotonesItemComponent } from '../botones-item/botones-item.component';

/** Formulario del bloque «Servicios»: hasta 12, con nombre, descripción y precio. */
@Component({
  selector: 'vit-formulario-servicios',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MensajeBloquePipe,
    BotonesItemComponent,
    CampoAnimacionComponent,
    GrupoPlegableComponent,
    SeccionPlegableComponent,
  ],
  templateUrl: './formulario-servicios.component.html',
})
export class FormularioServiciosComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioServicios });

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
  protected readonly lista = new ListaEditable(() => this.grupo().controls.items, () => grupoServicio(), LIMITES_BLOQUE.itemsMaximos);
  protected readonly cuenta = computed(() => textoCuentaLista(this.mensajes.servicios, this.lista.controles().length, this.lista.maximo));

  protected titulo(indice: number): string {
    return tituloDeItem(this.mensajes.servicio, indice);
  }

  protected resumen(valor: Record<string, unknown>): string {
    return resumenDeItem('servicio', valor);
  }
}
