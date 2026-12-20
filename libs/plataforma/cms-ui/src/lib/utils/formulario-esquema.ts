import { FormControl, FormGroup, Validators, type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';
import type { EsquemaBloque, PropiedadEsquema } from '../models/pagina';

export type TipoCampoEsquema = 'texto' | 'numero' | 'entero' | 'booleano' | 'opciones' | 'no_editable';

/** Un campo del formulario genérico de un bloque dinámico: una propiedad de primer nivel del esquema. */
export interface CampoEsquema {
  nombre: string;
  /** `title` del esquema; sin él, el nombre de la propiedad. */
  etiqueta: string;
  tipo: TipoCampoEsquema;
  requerido: boolean;
  opciones: readonly (string | number)[];
  longitudMaxima: number | null;
}

export interface FormularioEsquema {
  grupo: FormGroup<Record<string, AbstractControl>>;
  campos: CampoEsquema[];
}

type Contenido = Record<string, unknown>;

const TIPOS_POR_ESQUEMA: Readonly<Record<string, TipoCampoEsquema>> = {
  string: 'texto',
  number: 'numero',
  integer: 'entero',
  boolean: 'booleano',
};

const validadorEntero: ValidatorFn = (control: AbstractControl<number | null>): ValidationErrors | null =>
  control.value === null || Number.isInteger(control.value) ? null : { entero: true };

/**
 * Formulario desde el esquema de `GET /v1/cms/tipos-bloque`: `string`, `number`, `integer`, `boolean` y `enum` con sus
 * límites. Una propiedad de otro tipo no tiene control y conserva su valor (`contenidoDesdeFormulario`).
 */
export function crearFormularioEsquema(esquema: EsquemaBloque, contenido: Contenido): FormularioEsquema {
  const requeridos = new Set(esquema.required ?? []);
  const campos = Object.entries(esquema.properties ?? {}).map(([nombre, propiedad]) => campoDe(nombre, propiedad, requeridos.has(nombre)));
  const controles: Record<string, AbstractControl> = {};
  for (const campo of campos) {
    if (campo.tipo === 'no_editable') continue;
    controles[campo.nombre] = controlDe(campo, esquema.properties?.[campo.nombre] ?? {}, contenido[campo.nombre]);
  }
  return { grupo: new FormGroup(controles), campos };
}

/** El contenido del bloque: los valores del formulario, sin opcionales vacíos, más los campos que no se editan aquí. */
export function contenidoDesdeFormulario(formulario: FormularioEsquema, contenidoOriginal: Contenido): Contenido {
  const contenido: Contenido = {};
  for (const campo of formulario.campos) {
    const valor = campo.tipo === 'no_editable' ? contenidoOriginal[campo.nombre] : formulario.grupo.controls[campo.nombre].value;
    if (!estaVacio(valor)) contenido[campo.nombre] = valor;
  }
  return contenido;
}

function campoDe(nombre: string, propiedad: PropiedadEsquema, requerido: boolean): CampoEsquema {
  return {
    nombre,
    etiqueta: propiedad.title ?? nombre,
    tipo: tipoDe(propiedad),
    requerido,
    opciones: propiedad.enum ?? [],
    longitudMaxima: propiedad.maxLength ?? null,
  };
}

function tipoDe(propiedad: PropiedadEsquema): TipoCampoEsquema {
  if (propiedad.enum) return 'opciones';
  return TIPOS_POR_ESQUEMA[propiedad.type ?? ''] ?? 'no_editable';
}

function controlDe(campo: CampoEsquema, propiedad: PropiedadEsquema, valor: unknown): AbstractControl {
  const validadores = validadoresDe(campo, propiedad);
  if (campo.tipo === 'booleano') return new FormControl<boolean>(valor === true, { nonNullable: true, validators: validadores });
  if (campo.tipo === 'texto') return new FormControl<string>(typeof valor === 'string' ? valor : '', { nonNullable: true, validators: validadores });
  return new FormControl(valor ?? null, validadores);
}

function validadoresDe(campo: CampoEsquema, propiedad: PropiedadEsquema): ValidatorFn[] {
  const validadores: ValidatorFn[] = [];
  if (campo.requerido && campo.tipo !== 'booleano') validadores.push(Validators.required);
  if (propiedad.minLength !== undefined) validadores.push(Validators.minLength(propiedad.minLength));
  if (propiedad.maxLength !== undefined) validadores.push(Validators.maxLength(propiedad.maxLength));
  if (propiedad.minimum !== undefined) validadores.push(Validators.min(propiedad.minimum));
  if (propiedad.maximum !== undefined) validadores.push(Validators.max(propiedad.maximum));
  if (campo.tipo === 'entero') validadores.push(validadorEntero);
  return validadores;
}

function estaVacio(valor: unknown): boolean {
  return valor === undefined || valor === null || valor === '';
}
