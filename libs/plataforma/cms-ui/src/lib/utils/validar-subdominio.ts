import type { AbstractControl, ValidationErrors } from '@angular/forms';

// Las mismas reglas que `cms/src/domain/subdominio.ts`: así el formato se rechaza sin llamar a la API.
export const LONGITUD_MINIMA_SUBDOMINIO = 3;
export const LONGITUD_MAXIMA_SUBDOMINIO = 40;
/** Minúsculas, dígitos y guion, sin guion al borde. */
const FORMATO_SUBDOMINIO = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export const ERROR_SUBDOMINIO = 'subdominio';

export function esSubdominioValido(texto: string): boolean {
  const longitudValida = texto.length >= LONGITUD_MINIMA_SUBDOMINIO && texto.length <= LONGITUD_MAXIMA_SUBDOMINIO;
  return longitudValida && FORMATO_SUBDOMINIO.test(texto);
}

/** Vacío lo deja a `Validators.required`. */
export function validarSubdominio(control: AbstractControl<string>): ValidationErrors | null {
  const texto = control.value;
  if (!texto || esSubdominioValido(texto)) return null;
  return { [ERROR_SUBDOMINIO]: true };
}
