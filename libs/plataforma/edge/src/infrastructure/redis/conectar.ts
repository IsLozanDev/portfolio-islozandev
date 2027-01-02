import type { Redis } from 'ioredis';

/** lazyConnect: la primera llamada abre la conexión; después ioredis reconecta solo. */
export async function conectar(redis: Redis): Promise<void> {
  if (redis.status === 'wait') await redis.connect();
}
