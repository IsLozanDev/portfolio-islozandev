import { Component, computed, input } from '@angular/core';
import { ReactiveFormsModule, type FormGroup } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { DISPOSICION_LATERAL, type DisposicionGaleria } from '@vitrina/plataforma/cms-render';
import { AYUDAS_DISPOSICION, ETIQUETAS_DISPOSICION } from '../../models/catalogo-bloques';
import { MENSAJES_FORMULARIO_BLOQUE, MENSAJES_VALIDACION_BLOQUE, textoCuentaLista } from '../../models/mensajes-pagina';
import { MensajeBloquePipe } from '../../pipes/mensaje-bloque.pipe';
import { grupoImagenGaleria, LIMITES_BLOQUE, type FormularioGaleria } from '../../utils/formularios-bloque';
import { ListaEditable } from '../../utils/lista-editable';
import { BotonesItemComponent } from '../botones-item/botones-item.component';
import { CampoAnimacionComponent } from '../campo-animacion/campo-animacion.component';
import { CampoImagenComponent } from '../campo-imagen/campo-imagen.component';

/** Formulario del bloque «Galería»: hasta 24 imágenes, cada una con texto alternativo, en rejilla o de lado (84c). */
@Component({
  selector: 'vit-formulario-galeria',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MensajeBloquePipe, BotonesItemComponent, CampoImagenComponent, CampoAnimacionComponent],
  templateUrl: './formulario-galeria.component.html',
})
export class FormularioGaleriaComponent {
  readonly grupo = input.required({ transform: (grupo: FormGroup) => grupo as unknown as FormularioGaleria });
  readonly paginaId = input.required<string>();

  protected readonly mensajes = MENSAJES_FORMULARIO_BLOQUE;
  protected readonly limites = LIMITES_BLOQUE;
  protected readonly lateral = DISPOSICION_LATERAL;
  protected readonly ayudasDisposicion = AYUDAS_DISPOSICION;
  protected readonly errorLateral = MENSAJES_VALIDACION_BLOQUE['imagenesLateral'];
  protected readonly disposiciones = (Object.keys(ETIQUETAS_DISPOSICION) as DisposicionGaleria[]).map((valor) => ({
    valor,
    etiqueta: ETIQUETAS_DISPOSICION[valor],
  }));
  protected readonly lista = new ListaEditable(() => this.grupo().controls.imagenes, () => grupoImagenGaleria(), LIMITES_BLOQUE.imagenesGaleria);
  protected readonly cuenta = computed(() => textoCuentaLista(this.mensajes.imagenes, this.lista.controles().length, this.lista.maximo));
}
