import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis } from 'ioredis';
import type { Server } from 'socket.io';
import type { CanalAgentes } from '../../application/ports/canal-agentes.js';

/** Prefijo de los canales de Redis con los que se hablan las réplicas. */
const PREFIJO_CANALES = 'edge:canal';

export const salaDeAgente = (agenteId: string): string => `agente:${agenteId}`;

/** El servidor de Socket.IO de esta réplica, unido a los de las demás por Redis. */
export class CanalAgentesSocketIo implements CanalAgentes {
  private servidor: Server | null = null;

  constructor(
    private readonly publicador: Redis,
    private readonly suscriptor: Redis,
  ) {}

  /** Lo llama el gateway cuando Nest ya creó el servidor. */
  usarServidor(servidor: Server): void {
    servidor.adapter(createAdapter(this.publicador, this.suscriptor, { key: PREFIJO_CANALES }));
    this.servidor = servidor;
  }

  desconectarAgente(agenteId: string): void {
    this.cerrarSala(salaDeAgente(agenteId));
  }

  /** Cada conexión está siempre en una sala con su propio id. */
  desconectarConexion(conexionId: string): void {
    this.cerrarSala(conexionId);
  }

  /** Primero las de esta réplica, que no dependen de Redis. */
  private cerrarSala(sala: string): void {
    this.servidor?.local.in(sala).disconnectSockets(true);
    this.servidor?.in(sala).disconnectSockets(true);
  }
}
