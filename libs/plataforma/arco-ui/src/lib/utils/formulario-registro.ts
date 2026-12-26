import { FormControl, FormGroup, Validators, type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';
import type { CanalArco, DerechoArco, TipoDocumentoTitular } from '../models/derechos-arco';
import {
  LONGITUD_MAXIMA_CORREO_TITULAR,
  LONGITUD_MAXIMA_DESCRIPCION,
  LONGITUD_MAXIMA_DOCUMENTO_TITULAR,
  LONGITUD_MAXIMA_NOMBRE_TITULAR,
  LONGITUD_MINIMA_DESCRIPCION,
} from '../models/limites-arco';
import type { DatosRegistroArco } from '../models/solicitud-arco';
import { hoyEnPeru } from './hoy-en-peru';

export const ERROR_FECHA_FUTURA = 'fechaFutura';
export const ERROR_CORREO_REQUERIDO = 'correoRequerido';
/** Un 422 de la API marcado en el campo; su valor es el mensaje. */
export const ERROR_API = 'api';

const CANAL_POR_DEFECTO: CanalArco = 'PRESENCIAL';
const TIPO_DOCUMENTO_POR_DEFECTO: TipoDocumentoTitular = 'DNI';

export type GrupoRegistroArco = ReturnType<typeof crearGrupoRegistro>;

/** `Date` local del datepicker como `YYYY-MM-DD`. */
export function diaDesdeFecha(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** `YYYY-MM-DD` como `Date` local a medianoche, como la entrega el datepicker. */
export function fechaDesdeDia(dia: string): Date {
  const [anio, mes, diaDelMes] = dia.split('-').map(Number);
  return new Date(anio, mes - 1, diaDelMes);
}

/** La fecha de recepción no puede pasar de hoy en hora de Perú (spec 64). */
export function noFutura(hoy: () => string = hoyEnPeru): ValidatorFn {
  return (control: AbstractControl<Date | null>): ValidationErrors | null => {
    const fecha = control.value;
    if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) return null;
    return diaDesdeFecha(fecha) > hoy() ? { [ERROR_FECHA_FUTURA]: true } : null;
  };
}

/**
 * En canal CORREO el correo del titular es obligatorio: por ahí se responde. El error va en el campo y no en el grupo,
 * para que `mat-error` lo muestre junto al correo.
 */
function correoSegunCanal(grupo: AbstractControl): ValidationErrors | null {
  const canal = grupo.get('canal')?.value as CanalArco | null;
  const correo = grupo.get('titular.correo');
  if (!correo) return null;
  const propios = { ...correo.errors };
  delete propios[ERROR_CORREO_REQUERIDO];
  const falta = canal === 'CORREO' && !String(correo.value ?? '').trim();
  if (falta) correo.setErrors({ ...propios, [ERROR_CORREO_REQUERIDO]: true });
  else correo.setErrors(Object.keys(propios).length > 0 ? propios : null);
  return null;
}

export function crearGrupoRegistro(hoy: () => string = hoyEnPeru) {
  return new FormGroup(
    {
      derecho: new FormControl<DerechoArco | null>(null, Validators.required),
      canal: new FormControl<CanalArco>(CANAL_POR_DEFECTO, { nonNullable: true, validators: Validators.required }),
      recibidaEn: new FormControl<Date | null>(fechaDesdeDia(hoy()), [Validators.required, noFutura(hoy)]),
      descripcion: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(LONGITUD_MINIMA_DESCRIPCION), Validators.maxLength(LONGITUD_MAXIMA_DESCRIPCION)],
      }),
      titular: new FormGroup({
        tipoDocumento: new FormControl<TipoDocumentoTitular>(TIPO_DOCUMENTO_POR_DEFECTO, { nonNullable: true, validators: Validators.required }),
        numeroDocumento: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(LONGITUD_MAXIMA_DOCUMENTO_TITULAR)] }),
        nombre: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(LONGITUD_MAXIMA_NOMBRE_TITULAR)] }),
        correo: new FormControl('', { nonNullable: true, validators: [Validators.email, Validators.maxLength(LONGITUD_MAXIMA_CORREO_TITULAR)] }),
      }),
    },
    { validators: correoSegunCanal },
  );
}

/** Lo que se envía; solo se llama con el grupo válido y el documento ya `DISPONIBLE`. */
export function datosDeRegistro(grupo: GrupoRegistroArco, id: string, documentoArchivoId: string): DatosRegistroArco {
  const valor = grupo.getRawValue();
  return {
    id,
    derecho: valor.derecho as DerechoArco,
    canal: valor.canal,
    recibidaEn: diaDesdeFecha(valor.recibidaEn as Date),
    descripcion: valor.descripcion,
    titular: { ...valor.titular, correo: valor.titular.correo || null },
    documentoArchivoId,
  };
}
