import type { Redis } from 'ioredis';
import type { TokensUsados } from '../../application/ports/tokens-usados.js';
import { conectar } from './conectar.js';

/** Cubre la vida de un token con la tolerancia de reloj: después, el vencimiento ya lo rechaza. */
const VIGENCIA_JTI_SEGUNDOS = 120;
const RESPUESTA_SET_TOMADO = 'OK';

export class TokensUsadosRedis implements TokensUsados {
  constructor(private readonly redis: Redis) {}

  async usar(jti: string): Promise<boolean> {
    await conectar(this.redis);
    return (await this.redis.set(`edge:jti:${jti}`, '1', 'EX', VIGENCIA_JTI_SEGUNDOS, 'NX')) === RESPUESTA_SET_TOMADO;
  }
}
