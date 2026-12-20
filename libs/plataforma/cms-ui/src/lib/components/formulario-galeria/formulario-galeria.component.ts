import { Component, computed, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MENSAJES_FORMULARIO_BLOQUE, textoCuentaLista } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { grupoImagenGaleria, LIMITES_BLOQUE, type FormularioGaleria } from '../../utils/formularios-bloque';
import { ListaEditable } from '../../utils/lista-editable';
import { BotonesItemComponent } from '../botones-item/botones-item.component';
import { CampoImagenComponent } from '../campo-imagen/campo-imagen.component';

/** Formulario del bloque «Galería»: hasta 24 imágenes, cada una con texto alternativo. */
@Component({
  selector: 'vit-formulario-galeria',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MensajeBloquePipe, BotonesItemComponent, CampoImagenComponent],
  templateUrl: './formulario-galeria.component.html',
})
export class FormularioGaleriaComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioGaleria });
  readonly paginaId = input.required<string>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
  protected readonly lista = new ListaEditable(() => this.grupo().controls.imagenes, () => grupoImagenGaleria(), LIMITES_BLOQUE.imagenesGaleria);
  protected readonly cuenta = computed(() => textoCuentaLista(this.mensajes.imagenes, this.lista.controles().length, this.lista.maximo));
}
