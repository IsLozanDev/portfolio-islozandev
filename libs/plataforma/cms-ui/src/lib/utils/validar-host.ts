import type { AbstractControl, ValidationErrors } from '@angular/forms';

// Las mismas reglas que `cms/src/domain/host.ts`. Que no caiga bajo un dominio de la plataforma lo decide la API.
const LONGITUD_MAXIMA_HOST = 253;
const ETIQUETAS_MINIMAS = 2;
/** Etiqueta DNS de 1 a 63 caracteres: minúsculas, dígitos y guion, sin guion al borde. */
const FORMATO_ETIQUETA = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export const ERROR_HOST = 'host';

/** El DNS no distingue mayúsculas: se envía en minúsculas y sin espacios. */
export function normalizarHost(texto: string): string {
  return texto.trim().toLowerCase();
}

/** FQDN sin esquema, puerto, ruta ni punto final. */
export function esHostValido(texto: string): boolean {
  const host = normalizarHost(texto);
  if (host.length === 0 || host.length > LONGITUD_MAXIMA_HOST) return false;
  const etiquetas = host.split('.');
  return etiquetas.length >= ETIQUETAS_MINIMAS && etiquetas.every((etiqueta) => FORMATO_ETIQUETA.test(etiqueta));
}

/** Vacío lo deja a `Validators.required`. */
export function validarHost(control: AbstractControl<string>): ValidationErrors | null {
  const texto = control.value;
  if (!texto || esHostValido(texto)) return null;
  return { [ERROR_HOST]: true };
}
