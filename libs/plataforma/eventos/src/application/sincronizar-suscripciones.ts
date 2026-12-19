import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { SuscripcionSinDeclararError } from '../domain/errores.js';
import { detenerOAvisar, type PoliticaArranque } from './modo-arranque.js';
import type { CatalogoEventos, ProcesoSuscriptor, SuscripcionDeclarada } from './ports/catalogo.js';

export interface SincronizarSuscripcionesComando {
  proceso: ProcesoSuscriptor;
  suscripciones: readonly SuscripcionDeclarada[];
  /** Las del código de este proceso; los tipos de productos externos se leen de `sync.esquema_evento`. */
  declaraciones: readonly DeclaracionEvento[];
}

export interface ResultadoSincronizacion {
  agregadas: number;
  borradas: number;
}

/**
 * Deja en `sync.suscripcion_evento` las suscripciones que el proceso tiene hoy (TR-RF-094): inserta las nuevas y
 * borra las que ya no declara, en una transacción. No toca las filas de otro proceso.
 */
export class SincronizarSuscripciones {
  constructor(
    private readonly catalogo: CatalogoEventos,
    private readonly politica: PoliticaArranque,
  ) {}

  ejecutar({ proceso, suscripciones, declaraciones }: SincronizarSuscripcionesComando): Promise<ResultadoSincronizacion> {
    return this.catalogo.transaccion(async (sesion) => {
      const tiposDeclarados = new Set([...declaraciones, ...(await sesion.esquemas.listar())].map(({ tipo }) => tipo));
      const sinDeclarar = suscripciones.filter(({ tipo }) => !tiposDeclarados.has(tipo)).map(claveDe);
      if (sinDeclarar.length > 0) detenerOAvisar(this.politica, new SuscripcionSinDeclararError(sinDeclarar), { suscripciones: sinDeclarar });

      const registradas = (await sesion.suscripciones.listar()).filter((registrada) => registrada.proceso === proceso);
      const clavesRegistradas = new Set(registradas.map(claveDe));
      const clavesActuales = new Set(suscripciones.map(claveDe));
      const nuevas = suscripciones.filter((suscripcion) => !clavesRegistradas.has(claveDe(suscripcion)));
      const retiradas = registradas.filter((registrada) => !clavesActuales.has(claveDe(registrada)));

      if (retiradas.length > 0) await sesion.suscripciones.borrar(proceso, retiradas);
      if (nuevas.length > 0) await sesion.suscripciones.guardar(proceso, nuevas);
      return { agregadas: nuevas.length, borradas: retiradas.length };
    });
  }
}

function claveDe({ tipo, consumidor }: SuscripcionDeclarada): string {
  return `${consumidor}:${tipo}`;
}
