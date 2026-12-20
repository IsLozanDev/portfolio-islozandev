import type { Redis } from 'ioredis';
import type { CacheUbicaciones } from '../../application/ports/cache-ubicaciones.js';
import type { LugarEncontrado } from '../../application/ports/geocodificador.js';

const CLAVE_TURNO = 'cms:geo:turno';
const PREFIJO_USUARIO = 'cms:geo:usuario';
/** La política de Nominatim: como máximo un pedido por segundo. */
const DURACION_TURNO_MS = 1_000;
const VENTANA_USUARIO_S = 60;
const RESPUESTA_SET_TOMADO = 'OK';

/** Cliente creado con `crearClienteRedis` de seg: sin cola offline, un intento y timeouts cortos. */
export class CacheUbicacionesRedis implements CacheUbicaciones {
  constructor(private readonly redis: Redis) {}

  async leer(clave: string): Promise<LugarEncontrado[] | null> {
    await this.conectar();
    const guardado = await this.redis.get(clave);
    return guardado === null ? null : (JSON.parse(guardado) as LugarEncontrado[]);
  }

  async guardar(clave: string, lugares: LugarEncontrado[], vigenciaSegundos: number): Promise<void> {
    await this.conectar();
    await this.redis.set(clave, JSON.stringify(lugares), 'EX', vigenciaSegundos);
  }

  async tomarTurno(): Promise<boolean> {
    await this.conectar();
    return (await this.redis.set(CLAVE_TURNO, '1', 'PX', DURACION_TURNO_MS, 'NX')) === RESPUESTA_SET_TOMADO;
  }

  /** La ventana empieza con la primera búsqueda: `EXPIRE NX` no la alarga con las siguientes. */
  async contarBusqueda(usuarioId: string): Promise<number> {
    await this.conectar();
    const clave = `${PREFIJO_USUARIO}:${usuarioId}`;
    const resultados = await this.redis.multi().incr(clave).expire(clave, VENTANA_USUARIO_S, 'NX').exec();
    if (!resultados) throw new Error('Redis descartó la transacción del conteo de búsquedas');
    const [errorConteo, conteo] = resultados[0];
    if (errorConteo) throw errorConteo;
    return conteo as number;
  }

  /** lazyConnect: la primera llamada abre la conexión; después ioredis reconecta solo. */
  private async conectar(): Promise<void> {
    if (this.redis.status === 'wait') await this.redis.connect();
  }
}
