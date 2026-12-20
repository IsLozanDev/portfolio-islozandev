import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv';
import type { ProblemaContenido, ValidadorContenido } from '../../domain/bloques/validador-contenido.js';

type Esquema = Record<string, unknown>;

/** JSON Schema completo con Ajv. Los esquemas son constantes del código: la caché de compilados va por identidad. */
export class ValidadorContenidoAjv implements ValidadorContenido {
  // verbose: el error trae parentSchema y el mensaje se arma con los límites del propio esquema.
  private readonly ajv = new Ajv({ verbose: true });
  private readonly compilados = new WeakMap<object, ValidateFunction>();

  validar(esquema: object, contenido: unknown): ProblemaContenido | null {
    const validar = this.compilar(esquema);
    if (validar(contenido)) return null;
    const [error] = validar.errors ?? [];
    return { campo: campoDe(error), mensaje: mensajeDe(error) };
  }

  private compilar(esquema: object): ValidateFunction {
    let validar = this.compilados.get(esquema);
    if (!validar) {
      validar = this.ajv.compile(esquema);
      this.compilados.set(esquema, validar);
    }
    return validar;
  }
}

function campoDe(error: ErrorObject | undefined): string {
  const ruta = error?.instancePath ?? '';
  if (error?.keyword === 'required') return `${ruta}/${(error.params as { missingProperty: string }).missingProperty}`;
  if (error?.keyword === 'additionalProperties') return `${ruta}/${(error.params as { additionalProperty: string }).additionalProperty}`;
  return ruta;
}

function mensajeDe(error: ErrorObject | undefined): string {
  const padre = (error?.parentSchema ?? {}) as Esquema;
  switch (error?.keyword) {
    case 'required':
      return 'es obligatorio';
    case 'additionalProperties':
      return 'no es un campo de este bloque';
    case 'type':
      return `debe ser de tipo ${String(padre['type'])}`;
    case 'minLength':
      return `debe tener al menos ${String(padre['minLength'])} caracteres`;
    case 'maxLength':
      return `debe tener como máximo ${String(padre['maxLength'])} caracteres`;
    case 'minItems':
      return `debe tener al menos ${String(padre['minItems'])} elementos`;
    case 'maxItems':
      return `debe tener como máximo ${String(padre['maxItems'])} elementos`;
    case 'minimum':
    case 'maximum':
      return `debe estar entre ${String(padre['minimum'])} y ${String(padre['maximum'])}`;
    case 'enum':
      return `debe ser uno de: ${(padre['enum'] as string[]).join(', ')}`;
    case 'pattern':
      return 'no tiene el formato permitido (sin HTML; enlaces relativos, https, mailto o tel)';
    default:
      return `no cumple el esquema (${error?.keyword ?? 'desconocido'})`;
  }
}
