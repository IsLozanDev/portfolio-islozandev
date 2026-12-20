import { Component, computed, input } from '@angular/core';
import { ReactiveFormsModule, type FormControl } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ANIMACIONES_POR_TIPO, type Animacion } from '@vitrina/plataforma/cms-render';
import { AYUDAS_ANIMACION, ETIQUETAS_ANIMACION } from '../../models/catalogo-bloques';
import { MENSAJES_FORMULARIO_BLOQUE } from '../../models/mensajes-pagina';

/** «Animación» de un bloque (84c): solo las opciones que su tipo admite, con lo que hace la elegida. */
@Component({
  selector: 'vit-campo-animacion',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatSelectModule],
  templateUrl: './campo-animacion.component.html',
})
export class CampoAnimacionComponent {
  readonly control = input.required<FormControl<Animacion>>();
  readonly tipo = input.required<string>();

  protected readonly etiqueta = MENSAJES_FORMULARIO_BLOQUE.animacion;
  protected readonly ayudas = AYUDAS_ANIMACION;
  protected readonly opciones = computed(() =>
    (ANIMACIONES_POR_TIPO[this.tipo()] ?? []).map((valor) => ({ valor, etiqueta: ETIQUETAS_ANIMACION[valor] })),
  );
}
