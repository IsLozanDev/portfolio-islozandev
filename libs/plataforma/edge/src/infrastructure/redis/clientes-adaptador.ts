import type { Redis } from 'ioredis';

/**
 * Publicador y suscriptor del adaptador de Socket.IO. Al revés que el cliente de la presencia, esperan a que Redis vuelva:
 * el adaptador no atiende el rechazo de sus comandos y su suscripción tiene que sobrevivir a una caída.
 */
export function crearClientesAdaptador(redis: Redis, alFallar: (error: Error) => void): { publicador: Redis; suscriptor: Redis } {
  const crear = (): Redis => {
    const cliente = redis.duplicate({ enableOfflineQueue: true, maxRetriesPerRequest: null, commandTimeout: undefined });
    cliente.on('error', alFallar);
    return cliente;
  };
  return { publicador: crear(), suscriptor: crear() };
}
