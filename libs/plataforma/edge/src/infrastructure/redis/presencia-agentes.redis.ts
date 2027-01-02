import type { Redis } from 'ioredis';
import { RESULTADOS_RENOVACION, type PresenciaAgentes, type ResultadoRenovacion } from '../../application/ports/presencia-agentes.js';
import { conectar } from './conectar.js';

/** Un equipo apagado de golpe pasa a «Fuera de línea» en este plazo como máximo. */
const VIGENCIA_PRESENCIA_SEGUNDOS = 90;
const SIN_CAMBIOS = 0;

/** Renueva si la clave es de esta conexión o si se perdió (Redis reiniciado). Con otra conexión anotada no la toca. */
const RENOVAR = `
local actual = redis.call('GET', KEYS[1])
if actual and actual ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
return 1`;
const SOLTAR = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

export const clavePresencia = (agenteId: string): string => `edge:presencia:${agenteId}`;

/** Cliente creado con `crearClienteRedis` de seg: sin cola offline, un intento y timeouts cortos. */
export class PresenciaAgentesRedis implements PresenciaAgentes {
  constructor(private readonly redis: Redis) {}

  async tomar(agenteId: string, conexionId: string): Promise<string | null> {
    await conectar(this.redis);
    const anterior = await this.redis.set(clavePresencia(agenteId), conexionId, 'EX', VIGENCIA_PRESENCIA_SEGUNDOS, 'GET');
    return anterior === conexionId ? null : anterior;
  }

  async renovar(agenteId: string, conexionId: string): Promise<ResultadoRenovacion> {
    await conectar(this.redis);
    const resultado = await this.redis.eval(RENOVAR, 1, clavePresencia(agenteId), conexionId, VIGENCIA_PRESENCIA_SEGUNDOS);
    return resultado === SIN_CAMBIOS ? RESULTADOS_RENOVACION.reemplazada : RESULTADOS_RENOVACION.vigente;
  }

  async soltar(agenteId: string, conexionId: string): Promise<void> {
    await conectar(this.redis);
    await this.redis.eval(SOLTAR, 1, clavePresencia(agenteId), conexionId);
  }

  async presentes(agenteIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (agenteIds.length === 0) return new Set();
    await conectar(this.redis);
    const conexiones = await this.redis.mget(agenteIds.map(clavePresencia));
    return new Set(agenteIds.filter((_agenteId, indice) => conexiones[indice] !== null));
  }
}
