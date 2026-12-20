import { FormControl, FormGroup, Validators, type AbstractControl, type ValidationErrors } from '@angular/forms';
import { esColorValido, esFondoPropio, FONDO_SITIO, FONDOS_MARCA, type FondoBloque, type FondoMarca } from '@vitrina/plataforma/cms-render';

/** La quinta muestra: un color propio (84e). */
export const FONDO_OTRO = 'otro';
export type OpcionFondo = FondoMarca | typeof FONDO_OTRO;
export const OPCIONES_FONDO: readonly OpcionFondo[] = [...FONDOS_MARCA, FONDO_OTRO];
export const ERROR_COLOR_FONDO = 'colorFondo';

export interface ColoresMarca {
  primario: string;
  secundario: string;
}

export type GrupoFondo = FormGroup<{
  opcion: FormControl<OpcionFondo>;
  /** Solo habilitado con «Otro»: deshabilitado no invalida el panel. */
  color: FormControl<string>;
}>;

/** «Suave» es el 6 % del primario sobre el fondo del sitio, como `color-mix` en `cms-render`. */
const PROPORCION_SUAVE = 0.06;
const INICIOS_CANALES = [1, 3, 5];
const LONGITUD_CANAL = 2;
const BASE_HEXADECIMAL = 16;

function validarColor(control: AbstractControl<string>): ValidationErrors | null {
  return !control.value || esColorValido(control.value) ? null : { [ERROR_COLOR_FONDO]: true };
}

export function crearGrupoFondo(fondo: FondoBloque): GrupoFondo {
  const propio = esFondoPropio(fondo);
  return new FormGroup({
    opcion: new FormControl<OpcionFondo>(propio ? FONDO_OTRO : (fondo as FondoMarca), { nonNullable: true }),
    color: new FormControl({ value: propio ? fondo : '', disabled: !propio }, { nonNullable: true, validators: [Validators.required, validarColor] }),
  });
}

/**
 * Cambia de muestra. Al pasar a «Otro» el color arranca con el de la muestra que estaba elegida; al salir, el color
 * se deshabilita para que no cuente en la validez.
 */
export function elegirOpcionFondo(grupo: GrupoFondo, opcion: OpcionFondo, colores: ColoresMarca): void {
  const { opcion: controlOpcion, color } = grupo.controls;
  const anterior = controlOpcion.value;
  if (anterior === opcion) return;
  controlOpcion.setValue(opcion);
  controlOpcion.markAsDirty();
  if (opcion !== FONDO_OTRO) {
    color.disable();
    return;
  }
  if (anterior !== FONDO_OTRO) color.setValue(colorDeMuestra(anterior, colores));
  color.enable();
}

export function fondoDeGrupo(grupo: GrupoFondo): FondoBloque {
  const { opcion, color } = grupo.getRawValue();
  return opcion === FONDO_OTRO ? (color.toLowerCase() as FondoBloque) : opcion;
}

const COLOR_POR_MUESTRA: Readonly<Record<FondoMarca, (colores: ColoresMarca) => string>> = {
  ninguno: () => FONDO_SITIO,
  suave: (colores) => mezclar(colores.primario, FONDO_SITIO, PROPORCION_SUAVE),
  primario: (colores) => colores.primario.toLowerCase(),
  secundario: (colores) => colores.secundario.toLowerCase(),
};

/** El color con que se pinta la muestra, en `#rrggbb`. */
export function colorDeMuestra(fondo: FondoMarca, colores: ColoresMarca): string {
  return COLOR_POR_MUESTRA[fondo](colores);
}

function mezclar(color: string, base: string, proporcion: number): string {
  const canales = INICIOS_CANALES.map((inicio) => {
    const delColor = canal(color, inicio);
    const deLaBase = canal(base, inicio);
    return Math.round(delColor * proporcion + deLaBase * (1 - proporcion));
  });
  return `#${canales.map((valor) => valor.toString(BASE_HEXADECIMAL).padStart(LONGITUD_CANAL, '0')).join('')}`;
}

function canal(color: string, inicio: number): number {
  return Number.parseInt(color.slice(inicio, inicio + LONGITUD_CANAL), BASE_HEXADECIMAL);
}
