import { FormControl, Validators, type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';

/** Los mismos que valida la API (`domain/bloques/ancla.ts` de cms, spec 84d). */
export const PATRON_ANCLA = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ANCLA_MAXIMA = 40;
export const ERROR_ANCLA_FORMATO = 'anclaFormato';
export const ERROR_ANCLA_REPETIDA = 'anclaRepetida';

function validarFormato(control: AbstractControl<string>): ValidationErrors | null {
  const ancla = control.value.trim();
  return !ancla || PATRON_ANCLA.test(ancla) ? null : { [ERROR_ANCLA_FORMATO]: true };
}

function validarUnica(ocupadas: readonly string[]): ValidatorFn {
  return (control: AbstractControl<string>) => {
    const ancla = control.value.trim();
    return ancla && ocupadas.includes(ancla) ? { [ERROR_ANCLA_REPETIDA]: ancla } : null;
  };
}

/** El ancla de un bloque: opcional, sin normalizar (la API rechaza `Carta`) y distinta de las demás de la página. */
export function crearControlAncla(valor: string, ocupadas: readonly string[]): FormControl<string> {
  return new FormControl(valor, {
    nonNullable: true,
    validators: [Validators.maxLength(ANCLA_MAXIMA), validarFormato, validarUnica(ocupadas)],
  });
}
