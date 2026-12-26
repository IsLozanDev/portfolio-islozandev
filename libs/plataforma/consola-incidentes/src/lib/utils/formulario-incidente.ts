import { FormControl, FormGroup, Validators, type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';
import { mensajeDeValidacion } from '@vitrina/shared/ui';
import type { DatosMedidasIncidente } from '../models/incidente';
import { LONGITUD_MAXIMA_MEDIDAS } from '../models/limites-incidente';
import { MENSAJES_VALIDACION_INCIDENTE } from '../models/mensajes-incidentes';
import { fechaYHoraEnLima, instanteEnLima } from './fecha-hora-lima';

/** Errores propios de estos formularios; el resto lo redacta `mensajeDeValidacion` de `shared/ui`. */
export const ERRORES_INCIDENTE = { futura: 'futura', anterior: 'anteriorAlConocimiento', api: 'api' } as const;
const PATRON_HORA = /^\d{2}:\d{2}$/;
const VALOR_MINIMO_TITULARES = 0;
const PATRON_ENTERO = /^\d*$/;
const validadoresTitulares = [Validators.min(VALOR_MINIMO_TITULARES), Validators.pattern(PATRON_ENTERO)];

const MENSAJE_POR_ERROR: Readonly<Record<string, string>> = {
  [ERRORES_INCIDENTE.futura]: MENSAJES_VALIDACION_INCIDENTE.fechaFutura,
  [ERRORES_INCIDENTE.anterior]: MENSAJES_VALIDACION_INCIDENTE.anteriorAlConocimiento,
};

/** Mensaje del primer error de un control: el de la API (`api`) tal cual, los propios y luego los de `shared/ui`. */
export function mensajeDeError(errores: ValidationErrors | null): string | null {
  if (!errores) return null;
  const api = errores[ERRORES_INCIDENTE.api];
  if (typeof api === 'string') return api;
  const propio = Object.keys(errores).find((clave) => MENSAJE_POR_ERROR[clave]);
  return propio ? MENSAJE_POR_ERROR[propio] : mensajeDeValidacion(errores);
}

/** El error de la API va en el control hasta que el usuario lo cambia. */
export function marcarErrorDeApi(control: AbstractControl, mensaje: string): void {
  control.setErrors({ ...control.errors, [ERRORES_INCIDENTE.api]: mensaje });
  control.markAsTouched();
}

export type GrupoFechaHora = FormGroup<{ fecha: FormControl<Date | null>; hora: FormControl<string> }>;
export type GrupoMedidas = FormGroup<{ categorias: FormControl<string[]>; titulares: FormControl<number | null>; medidas: FormControl<string> }>;

/** Fecha y hora de Perú que no pueden ser futuras ni, con `minimo`, anteriores a él. */
export function grupoFechaHora(instante: Date | null, minimo: Date | null = null): GrupoFechaHora {
  return new FormGroup(controlesFechaHora(instante), { validators: validarFechaHora(() => new Date(), minimo) });
}

/** El instante elegido; solo se llama con el grupo válido. */
export function instanteDe(grupo: GrupoFechaHora): Date {
  const { fecha, hora } = grupo.getRawValue();
  return instanteEnLima(fecha, hora) ?? new Date(Number.NaN);
}

/** Categorías, titulares y medidas, prellenados con lo que ya tiene el incidente. */
export function grupoMedidas(actuales: DatosMedidasIncidente | null): GrupoMedidas {
  return new FormGroup({
    categorias: new FormControl(actuales?.categoriasDatos ?? [], { nonNullable: true }),
    titulares: new FormControl<number | null>(actuales?.titularesEstimados ?? null, validadoresTitulares),
    medidas: new FormControl(actuales?.medidas ?? '', { nonNullable: true, validators: Validators.maxLength(LONGITUD_MAXIMA_MEDIDAS) }),
  });
}

export function datosMedidasDe(grupo: GrupoMedidas): DatosMedidasIncidente {
  const { categorias, titulares, medidas } = grupo.getRawValue();
  return { categoriasDatos: categorias, titularesEstimados: titularesDe(titulares), medidas: textoOpcional(medidas) };
}

/** Controles de fecha (datepicker) y hora (`HH:mm`) de Perú, prellenados con un instante si lo hay. */
function controlesFechaHora(instante: Date | null): { fecha: FormControl<Date | null>; hora: FormControl<string> } {
  const inicial = instante ? fechaYHoraEnLima(instante) : null;
  return {
    fecha: new FormControl<Date | null>(inicial?.fecha ?? null, Validators.required),
    hora: new FormControl(inicial?.hora ?? '', { nonNullable: true, validators: [Validators.required, Validators.pattern(PATRON_HORA)] }),
  };
}

/**
 * En el grupo: la fecha y hora no pueden ser futuras ni (con `minimo`) anteriores a él. El error queda en el control
 * de la hora, que es donde se muestra.
 */
function validarFechaHora(ahora: () => Date, minimo: Date | null = null): ValidatorFn {
  return (grupo) => {
    const hora = grupo.get('hora');
    const instante = instanteEnLima(grupo.get('fecha')?.value ?? null, hora?.value ?? '');
    if (!hora || !instante) return null;
    const error = errorDeInstante(instante, ahora(), minimo);
    sincronizarError(hora, error);
    return null;
  };
}

function errorDeInstante(instante: Date, ahora: Date, minimo: Date | null): string | null {
  if (instante.getTime() > ahora.getTime()) return ERRORES_INCIDENTE.futura;
  if (minimo && instante.getTime() < minimo.getTime()) return ERRORES_INCIDENTE.anterior;
  return null;
}

/** Pone o quita el error de rango sin tocar los demás errores del control. */
function sincronizarError(control: AbstractControl, error: string | null): void {
  const errores: ValidationErrors = { ...control.errors };
  delete errores[ERRORES_INCIDENTE.futura];
  delete errores[ERRORES_INCIDENTE.anterior];
  if (error) errores[error] = true;
  control.setErrors(Object.keys(errores).length ? errores : null, { emitEvent: false });
}

/** Texto opcional: vacío o solo espacios va como null. */
function textoOpcional(valor: string): string | null {
  return valor.trim() || null;
}

/** El campo numérico de titulares, vacío como null. */
function titularesDe(valor: number | null): number | null {
  return valor === null || Number.isNaN(valor) ? null : valor;
}
