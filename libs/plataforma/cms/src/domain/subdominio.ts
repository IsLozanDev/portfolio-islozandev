import { SubdominioInvalidoError, SubdominioNoDisponibleError } from './errores.js';

/** Nombres que la plataforma usa o puede usar bajo cualquier dominio base. */
export const SUBDOMINIOS_RESERVADOS: readonly string[] = ['www', 'api', 'admin', 'app', 'mail', 'consola', 'soporte', 'estado'];

const LONGITUD_MINIMA = 3;
const LONGITUD_MAXIMA = 40;
/** Minúsculas, dígitos y guion, sin guion al borde. */
const FORMATO_SUBDOMINIO = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/** Etiqueta única en toda la plataforma: `<subdominio>.<dominio base del producto>`. */
export class Subdominio {
  private constructor(readonly valor: string) {}

  static crear(texto: string): Subdominio {
    exigirFormato(texto);
    if (esReservado(texto)) throw new SubdominioNoDisponibleError();
    return new Subdominio(texto);
  }

  hostBajo(dominioBase: string): string {
    return `${this.valor}.${dominioBase}`;
  }
}

export function esReservado(texto: string): boolean {
  return SUBDOMINIOS_RESERVADOS.includes(texto);
}

export function exigirFormato(texto: string): void {
  if (texto.length < LONGITUD_MINIMA || texto.length > LONGITUD_MAXIMA) {
    throw new SubdominioInvalidoError(`lleva de ${LONGITUD_MINIMA} a ${LONGITUD_MAXIMA} caracteres`);
  }
  if (!FORMATO_SUBDOMINIO.test(texto)) {
    throw new SubdominioInvalidoError('solo minúsculas, dígitos y guiones, sin guion al inicio ni al final');
  }
}
