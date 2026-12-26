import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import type { MensajesAnonimizados } from './ports/anonimizacion-mensajes.port.js';
import type { AnonimizadorMensajes, CriterioMensajesDePersona } from './ports/repositorios.js';

/** Un lote por `UPDATE`; el tope acota la transacción de la cancelación (riesgo del spec 68). */
export const TAMANO_LOTE_ANONIMIZACION = 500;
export const MAXIMO_LOTES_ANONIMIZACION = 20;

const NADA_QUE_ANONIMIZAR: MensajesAnonimizados = { mensajes: 0, pendientes: false };

export interface DependenciasAnonimizacionMensajes {
  unidadDeTrabajo: UnitOfWork;
  anonimizador: AnonimizadorMensajes;
}

/**
 * Spec 68, TR-RF-090: reemplaza destino, asunto y cuerpo de los mensajes de la persona, por lotes. Lo anonimizado
 * queda aunque se pase del tope: el reintento sigue con los que faltan.
 */
export class AnonimizarMensajesDePersona {
  constructor(private readonly dependencias: DependenciasAnonimizacionMensajes) {}

  ejecutar(criterio: CriterioMensajesDePersona): Promise<MensajesAnonimizados> {
    if (criterio.personaId === null && criterio.destinoHash === null) return Promise.resolve(NADA_QUE_ANONIMIZAR);
    return this.dependencias.unidadDeTrabajo.run(() => this.anonimizarPorLotes(criterio));
  }

  private async anonimizarPorLotes(criterio: CriterioMensajesDePersona): Promise<MensajesAnonimizados> {
    let mensajes = 0;
    for (let lote = 0; lote < MAXIMO_LOTES_ANONIMIZACION; lote += 1) {
      const anonimizados = await this.dependencias.anonimizador.anonimizarLote(criterio, TAMANO_LOTE_ANONIMIZACION);
      mensajes += anonimizados;
      if (anonimizados < TAMANO_LOTE_ANONIMIZACION) return { mensajes, pendientes: false };
    }
    return { mensajes, pendientes: true };
  }
}
