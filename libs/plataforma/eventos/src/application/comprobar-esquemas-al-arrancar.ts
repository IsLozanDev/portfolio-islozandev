import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { EsquemasSinRegistrarError } from '../domain/errores.js';
import { claveDeclaracion, mismaDeclaracion } from '../domain/registro-esquemas.js';
import { detenerOAvisar, type PoliticaArranque } from './modo-arranque.js';
import type { CatalogoEventos } from './ports/catalogo.js';

/**
 * Cada declaración del código debe existir idéntica en `sync.esquema_evento` (TR-RNF-117). Una sola lectura al
 * arrancar: la validación al publicar sigue en memoria.
 */
export class ComprobarEsquemasAlArrancar {
  constructor(
    private readonly catalogo: CatalogoEventos,
    private readonly politica: PoliticaArranque,
  ) {}

  async ejecutar(declaraciones: readonly DeclaracionEvento[]): Promise<void> {
    if (declaraciones.length === 0) return;
    const registradas = await this.catalogo.transaccion(({ esquemas }) => esquemas.listar());
    const registradaPorClave = new Map(registradas.map((registrada) => [claveDeclaracion(registrada), registrada]));
    const diferencias = declaraciones
      .filter((declaracion) => {
        const registrada = registradaPorClave.get(claveDeclaracion(declaracion));
        return !registrada || !mismaDeclaracion(registrada, declaracion);
      })
      .map(claveDeclaracion);
    if (diferencias.length === 0) return;
    detenerOAvisar(this.politica, new EsquemasSinRegistrarError(diferencias), { diferencias });
  }
}
