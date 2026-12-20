import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { crearClienteRedis } from '@vitrina/plataforma/seguridad';
import { claveUbicacion } from '../src/application/clave-ubicacion.js';
import { CacheUbicacionesRedis } from '../src/infrastructure/redis/cache-ubicaciones.redis.js';

// Redis 7 de docker-compose (local) o del servicio de CI, como las pruebas de seg, cfg y cat.
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const CLAVE_TURNO = 'cms:geo:turno';
const LUGARES = [{ nombre: '1234, Avenida La Mar, Miraflores, Lima, Perú', latitud: -12.116583, longitud: -77.043215 }];
const VIGENCIA_S = 2_592_000;
const esperar = (milisegundos: number) => new Promise((resolver) => setTimeout(resolver, milisegundos));

describe('CacheUbicacionesRedis (84h, Redis 7)', () => {
  let redis: Redis;
  let cache: CacheUbicacionesRedis;

  beforeAll(async () => {
    redis = crearClienteRedis(REDIS_URL);
    await redis.connect();
    cache = new CacheUbicacionesRedis(redis);
  });

  beforeEach(() => redis.del(CLAVE_TURNO));

  afterAll(() => redis.quit());

  it('guarda con vigencia y lee lo guardado; una clave sin guardar da null', async () => {
    const clave = claveUbicacion('pe', `Av. La Mar ${randomUUID()}`);
    await cache.guardar(clave, LUGARES, VIGENCIA_S);

    expect(await cache.leer(clave)).toEqual(LUGARES);
    const vigencia = await redis.ttl(clave);
    expect(vigencia).toBeGreaterThan(0);
    expect(vigencia).toBeLessThanOrEqual(VIGENCIA_S);
    expect(await cache.leer(claveUbicacion('pe', randomUUID()))).toBeNull();
  });

  it('el turno se da una vez por segundo', async () => {
    expect(await cache.tomarTurno()).toBe(true);
    expect(await cache.tomarTurno()).toBe(false);
    const vigencia = await redis.pttl(CLAVE_TURNO);
    expect(vigencia).toBeGreaterThan(0);
    expect(vigencia).toBeLessThanOrEqual(1_000);

    await esperar(1_050);
    expect(await cache.tomarTurno()).toBe(true);
  });

  it('cuenta las búsquedas del usuario en una ventana de 60 s que no se alarga', async () => {
    const usuarioId = randomUUID();
    expect(await cache.contarBusqueda(usuarioId)).toBe(1);
    await redis.expire(`cms:geo:usuario:${usuarioId}`, 30);
    expect(await cache.contarBusqueda(usuarioId)).toBe(2);
    expect(await redis.ttl(`cms:geo:usuario:${usuarioId}`)).toBeLessThanOrEqual(30);
    expect(await cache.contarBusqueda(randomUUID())).toBe(1);
  });
});
