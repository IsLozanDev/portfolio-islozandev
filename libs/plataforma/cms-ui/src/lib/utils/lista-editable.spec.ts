import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormArray, FormControl, FormGroup, Validators } from '@angular/forms';
import { ListaEditable } from './lista-editable';

const MAXIMO = 3;

describe('ListaEditable: ítems expandidos (84e)', () => {
  const item = (titulo: string) => new FormGroup({ titulo: new FormControl(titulo, { nonNullable: true, validators: Validators.required }) });
  let formulario: FormGroup<{ items: FormArray<ReturnType<typeof item>> }>;
  let lista: ListaEditable<ReturnType<typeof item>>;

  beforeEach(() => {
    formulario = new FormGroup({ items: new FormArray([item('Papas'), item('Pollo')]) });
    lista = runInInjectionContext(TestBed.inject(Injector), () => new ListaEditable(() => formulario.controls.items, () => item(''), MAXIMO));
    TestBed.tick();
  });

  it('los ítems que ya existen arrancan contraídos; el agregado se abre', () => {
    const [primero, segundo] = lista.controles();
    expect(lista.estaExpandido(primero)).toBe(false);
    expect(lista.estaExpandido(segundo)).toBe(false);
    lista.agregar();
    expect(lista.estaExpandido(lista.controles()[2])).toBe(true);
  });

  it('cada ítem se abre y se cierra por separado', () => {
    const [primero, segundo] = lista.controles();
    lista.cambiarExpandido(primero, true);
    expect(lista.estaExpandido(primero)).toBe(true);
    expect(lista.estaExpandido(segundo)).toBe(false);
    lista.cambiarExpandido(primero, false);
    expect(lista.estaExpandido(primero)).toBe(false);
  });

  it('un ítem tocado que queda inválido se expande; el válido no', () => {
    const [primero, segundo] = lista.controles();
    formulario.markAllAsTouched();
    segundo.controls.titulo.setValue('');
    expect(lista.estaExpandido(segundo)).toBe(true);
    expect(lista.estaExpandido(primero)).toBe(false);
  });

  it('un error marcado después (por ejemplo, un 422) también expande el ítem', () => {
    const [primero] = lista.controles();
    primero.markAsTouched();
    primero.controls.titulo.setErrors({ servidor: 'Muy largo' });
    expect(lista.estaExpandido(primero)).toBe(true);
  });
});
