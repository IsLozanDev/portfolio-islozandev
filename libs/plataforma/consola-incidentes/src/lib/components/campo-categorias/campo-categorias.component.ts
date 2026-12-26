import { Component, computed, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, type MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatChipsModule, type MatChipInputEvent } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { SUGERENCIAS_CATEGORIAS_DATOS } from '../../models/categorias-datos';
import { LONGITUD_MAXIMA_CATEGORIA, MAXIMO_CATEGORIAS } from '../../models/limites-incidente';
import { MENSAJES_ACCIONES_INCIDENTE } from '../../models/mensajes-incidentes';

/** Categorías de datos: chips de texto libre con sugerencias fijas (el spec 63 las guarda como `text[]`). */
@Component({
  selector: 'vit-campo-categorias',
  imports: [ReactiveFormsModule, MatAutocompleteModule, MatChipsModule, MatFormFieldModule, MatIconModule],
  templateUrl: './campo-categorias.component.html',
  host: { class: 'block pb-2' },
})
export class CampoCategoriasComponent {
  readonly control = input.required<FormControl<string[]>>();

  protected readonly mensajes = MENSAJES_ACCIONES_INCIDENTE;
  protected readonly separadores = [ENTER, COMMA];
  protected readonly largoMaximo = LONGITUD_MAXIMA_CATEGORIA;
  protected readonly texto = signal('');
  protected readonly sugerencias = computed(() => {
    const filtro = this.texto().trim().toLocaleLowerCase();
    const elegidas = new Set(this.control().value.map((categoria) => categoria.toLocaleLowerCase()));
    return SUGERENCIAS_CATEGORIAS_DATOS.filter((sugerencia) => !elegidas.has(sugerencia.toLocaleLowerCase()) && sugerencia.toLocaleLowerCase().includes(filtro));
  });

  protected agregarEscrita(evento: MatChipInputEvent): void {
    this.agregar(evento.value);
    evento.chipInput.clear();
  }

  protected agregarSugerida(evento: MatAutocompleteSelectedEvent, entrada: HTMLInputElement): void {
    this.agregar(String(evento.option.value));
    entrada.value = '';
  }

  protected quitar(categoria: string): void {
    this.control().setValue(this.control().value.filter((elegida) => elegida !== categoria));
  }

  private agregar(valor: string): void {
    const categoria = valor.trim().slice(0, LONGITUD_MAXIMA_CATEGORIA);
    const elegidas = this.control().value;
    const repetida = elegidas.some((elegida) => elegida.toLocaleLowerCase() === categoria.toLocaleLowerCase());
    this.texto.set('');
    if (!categoria || repetida || elegidas.length >= MAXIMO_CATEGORIAS) return;
    this.control().setValue([...elegidas, categoria]);
  }
}
