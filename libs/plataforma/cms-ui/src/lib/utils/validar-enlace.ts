import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { esEnlacePermitido } from '@vitrina/plataforma/cms-render';

/** El mismo tope que el esquema `enlace` de los bloques (spec 84). */
export const LONGITUD_MAXIMA_ENLACE = 2000;

/** Ruta del sitio (`/…`), `https://`, `mailto:` o `tel:`. Un valor vacío lo resuelve `Validators.required`. */
export const validadorEnlace: ValidatorFn = (control: AbstractControl<string>): ValidationErrors | null => {
  const enlace = control.value ?? '';
  if (enlace.length === 0) return null;
  if (enlace.length > LONGITUD_MAXIMA_ENLACE || !esEnlacePermitido(enlace)) return { enlace: true };
  return null;
};
