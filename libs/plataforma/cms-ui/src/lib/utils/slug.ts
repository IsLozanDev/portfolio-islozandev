import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Las mismas reglas que `Slug` del dominio CMS (spec 84). */
export const LONGITUD_MAXIMA_SLUG = 80;
export const SLUGS_RESERVADOS: readonly string[] = ['cuenta', 'noticias', 'vista-previa'];
const FORMATO_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MARCAS_DIACRITICAS = /\p{Diacritic}/gu;
const SEPARADORES = /[^a-z0-9]+/g;
const GUIONES_AL_BORDE = /^-+|-+$/g;
const GUION = '-';

export type MotivoSlugInvalido = 'requerido' | 'longitud' | 'formato' | 'reservado';

/** «Nuestros especialistas» → `nuestros-especialistas`: minúsculas, sin tildes y con guiones. */
export function proponerSlug(titulo: string): string {
  return titulo
    .normalize('NFD')
    .replace(MARCAS_DIACRITICAS, '')
    .toLowerCase()
    .replace(SEPARADORES, GUION)
    .slice(0, LONGITUD_MAXIMA_SLUG)
    .replace(GUIONES_AL_BORDE, '');
}

export function validarSlug(slug: string): MotivoSlugInvalido | null {
  if (slug.length === 0) return 'requerido';
  if (slug.length > LONGITUD_MAXIMA_SLUG) return 'longitud';
  if (!FORMATO_SLUG.test(slug)) return 'formato';
  if (SLUGS_RESERVADOS.includes(slug)) return 'reservado';
  return null;
}

/** Error `{ slug: motivo }` para mostrar el texto de `MENSAJES_SLUG`. */
export const validadorSlug: ValidatorFn = (control: AbstractControl<string>): ValidationErrors | null => {
  const motivo = validarSlug(control.value ?? '');
  return motivo ? { slug: motivo } : null;
};
