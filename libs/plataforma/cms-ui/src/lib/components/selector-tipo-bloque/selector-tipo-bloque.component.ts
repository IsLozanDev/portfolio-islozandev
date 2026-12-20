import { Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TIPOS_ESTATICOS } from '@vitrina/plataforma/cms-render';
import { CATALOGO_BLOQUES, ICONO_BLOQUE_DINAMICO } from '../../models/catalogo-bloques';
import { MENSAJES_PANEL_BLOQUE } from '../../models/mensajes-pagina';
import type { TipoBloque } from '../../models/pagina';

interface OpcionTipo {
  codigo: string;
  nombre: string;
  icono: string;
  descripcion: string;
  dinamico: boolean;
}

/** Primer paso de «Agregar bloque»: los tipos estáticos y después los del producto, con «Del producto». */
@Component({
  selector: 'vit-selector-tipo-bloque',
  imports: [MatIconModule],
  templateUrl: './selector-tipo-bloque.component.html',
})
export class SelectorTipoBloqueComponent {
  readonly tiposDinamicos = input<readonly TipoBloque[]>([]);
  readonly elegido = output<string>();

  protected readonly mensajes = MENSAJES_PANEL_BLOQUE;
  protected readonly opciones = computed<OpcionTipo[]>(() => [
    ...TIPOS_ESTATICOS.map((codigo) => ({ codigo, ...CATALOGO_BLOQUES[codigo], dinamico: false })),
    ...this.tiposDinamicos().map((tipo) => ({
      codigo: tipo.codigo,
      nombre: tipo.nombre,
      icono: ICONO_BLOQUE_DINAMICO,
      descripcion: MENSAJES_PANEL_BLOQUE.descripcionDinamico,
      dinamico: true,
    })),
  ]);
}
