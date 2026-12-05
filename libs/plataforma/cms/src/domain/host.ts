import { DominioInvalidoError } from './errores.js';

const LONGITUD_MAXIMA = 253;
const ETIQUETAS_MINIMAS = 2;
/** Etiqueta DNS de 1 a 63 caracteres: minúsculas, dígitos y guion, sin guion al borde. */
const FORMATO_ETIQUETA = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** FQDN sin puerto, ruta ni punto final. El DNS no distingue mayúsculas: se guarda en minúsculas. */
export class Host {
  private constructor(readonly valor: string) {}

  static crear(texto: string): Host {
    const normalizado = texto.trim().toLowerCase();
    if (normalizado.length === 0 || normalizado.length > LONGITUD_MAXIMA) {
      throw new DominioInvalidoError(`lleva de 1 a ${LONGITUD_MAXIMA} caracteres`);
    }
    const etiquetas = normalizado.split('.');
    if (etiquetas.length < ETIQUETAS_MINIMAS || !etiquetas.every((etiqueta) => FORMATO_ETIQUETA.test(etiqueta))) {
      throw new DominioInvalidoError('no es un nombre de dominio completo, sin puerto ni ruta');
    }
    return new Host(normalizado);
  }

  /** Es el dominio base o un nombre bajo él. */
  caeBajo(dominioBase: string): boolean {
    const base = dominioBase.toLowerCase();
    return this.valor === base || this.valor.endsWith(`.${base}`);
  }

  /** Para un dominio propio: no puede caer bajo ningún dominio base de la plataforma. */
  exigirFueraDe(dominiosBase: readonly string[]): void {
    if (dominiosBase.some((dominioBase) => this.caeBajo(dominioBase))) {
      throw new DominioInvalidoError('pertenece a un dominio de la plataforma');
    }
  }
}
