import { Pipe, type PipeTransform } from '@angular/core';
import type { ValidationErrors } from '@angular/forms';
import { mensajeDeValidacion } from '@vitrina/shared/ui';
import { MENSAJES_VALIDACION_BLOQUE } from '../models/mensajes-pagina';

/** `<mat-error>{{ control.errors | mensajeBloque }}</mat-error>`: suma enlace, HTML y entero a los de `shared/ui`. */
@Pipe({ name: 'mensajeBloque' })
export class MensajeBloquePipe implements PipeTransform {
  transform(errores: ValidationErrors | null): string | null {
    const propio = Object.keys(errores ?? {}).find((clave) => clave in MENSAJES_VALIDACION_BLOQUE);
    return propio ? MENSAJES_VALIDACION_BLOQUE[propio] : mensajeDeValidacion(errores);
  }
}
