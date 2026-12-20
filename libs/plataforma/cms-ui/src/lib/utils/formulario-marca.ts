import { FormControl, FormGroup, Validators, type AbstractControl, type ValidationErrors } from '@angular/forms';
import type { CargaCambiarMarca, MarcaSitio } from '../models/sitio';
import { esColorValido } from '@vitrina/plataforma/cms-render';

export const ERROR_COLOR = 'color';

export type GrupoMarca = FormGroup<{
  /** El archivo subido queda aquí como cambio pendiente hasta «Guardar cambios»; null es «Quitar». */
  logoArchivoId: FormControl<string | null>;
  faviconArchivoId: FormControl<string | null>;
  colorPrimario: FormControl<string>;
  colorSecundario: FormControl<string>;
  tipografia: FormControl<string>;
}>;

/** Vacío lo deja a `Validators.required`. */
function validarColor(control: AbstractControl<string>): ValidationErrors | null {
  return !control.value || esColorValido(control.value) ? null : { [ERROR_COLOR]: true };
}

function campoColor(): FormControl<string> {
  return new FormControl('', { nonNullable: true, validators: [Validators.required, validarColor] });
}

export function crearGrupoMarca(): GrupoMarca {
  return new FormGroup({
    logoArchivoId: new FormControl<string | null>(null),
    faviconArchivoId: new FormControl<string | null>(null),
    colorPrimario: campoColor(),
    colorSecundario: campoColor(),
    tipografia: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
}

/** Los valores guardados del sitio; deja el formulario sin cambios pendientes. */
export function cargarMarca(grupo: GrupoMarca, marca: MarcaSitio): void {
  grupo.reset({
    logoArchivoId: marca.logoArchivoId,
    faviconArchivoId: marca.faviconArchivoId,
    colorPrimario: marca.colorPrimario,
    colorSecundario: marca.colorSecundario,
    tipografia: marca.tipografia,
  });
}

/** Cuerpo del `PUT` con la versión del sitio que se leyó; los colores en minúsculas, como los guarda el back. */
export function aCargaMarca(grupo: GrupoMarca, version: number): CargaCambiarMarca {
  const valor = grupo.getRawValue();
  return {
    logo_archivo_id: valor.logoArchivoId,
    favicon_archivo_id: valor.faviconArchivoId,
    color_primario: valor.colorPrimario.toLowerCase(),
    color_secundario: valor.colorSecundario.toLowerCase(),
    tipografia: valor.tipografia,
    version,
  };
}
