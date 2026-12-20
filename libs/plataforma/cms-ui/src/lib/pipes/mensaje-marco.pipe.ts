import { Pipe, type PipeTransform } from '@angular/core';
import type { ValidationErrors } from '@angular/forms';
import { mensajeDeValidacion } from '@vitrina/shared/ui';
import { MENSAJES_VALIDACION_MARCO } from '../models/mensajes-sitio';

/** `<mat-error>{{ control.errors | mensajeMarco }}</mat-error>`: suma WhatsApp, redes, https y el error de la API a los de `shared/ui`. */
@Pipe({ name: 'mensajeMarco' })
export class MensajeMarcoPipe implements PipeTransform {
  transform(errores: ValidationErrors | null): string | null {
    const propio = Object.keys(errores ?? {}).find((clave) => clave in MENSAJES_VALIDACION_MARCO);
    return propio ? MENSAJES_VALIDACION_MARCO[propio] : mensajeDeValidacion(errores);
  }
}
