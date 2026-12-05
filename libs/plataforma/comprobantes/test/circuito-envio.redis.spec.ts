import { randomUUID } from 'node:crypto';
import { PseSimulador } from '../src/infrastructure/pse/simulador/pse.simulador.js';
import type { Redis } from 'ioredis';
import { crearClienteRedis } from '@vitrina/plataforma/seguridad';
import type { CredencialesPse } from '../src/application/ports/pse-ose.port.js';
import { APERTURA_CIRCUITO_MIN, MINIMO_ENVIOS_CIRCUITO } from '../src/domain/envio/circuito.js';
import type { DocumentoElectronico } from '../src/domain/documento-electronico.js';
import type { RespuestaPse } from '../src/domain/respuesta-pse.js';
import { EstadosCircuito } from '../src/infrastructure/metricas-circuito.js';
import { CODIGO_CIRCUITO_ABIERTO, PseConCircuito } from '../src/infrastructure/pse/pse-con-circuito.js';
import { CircuitoEnvioRedis, EVENTOS_LOG_CIRCUITO } from '../src/infrastructure/redis/circuito-envio.redis.js';
import { RelojFijo } from './support/dobles.js';
import type { Registro } from './support/dobles-envio.js';

// Redis 7 de docker-compose (local) o del servicio de CI, como las pruebas de cat y arc.
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const REDIS_INACCESIBLE = 'redis://127.0.0.1:1';
const AMBIENTE = 'BETA';
const MINUTO_MS = 60_000;

const CREDENCIALES: CredencialesPse = { url: null, usuario: 'MODDATOS', token: 'clave', ambiente: AMBIENTE };
const DOCUMENTO = {} as DocumentoElectronico;

function respuesta(resultado: RespuestaPse['resultado'], codigo: string | null = null): RespuestaPse {
  return { resultado, codigo, descripcion: null, observaciones: [] };
}

/** Responde lo que se le pida y cuenta las llamadas. */
class PseGuionado extends PseSimulador {
  llamadas = 0;
  siguiente: RespuestaPse = respuesta('ACEPTADO', '0');

  override enviarComprobante(): Promise<RespuestaPse> {
    this.llamadas += 1;
    return Promise.resolve(this.siguiente);
  }

  override consultarCdr(): Promise<RespuestaPse> {
    return Promise.resolve(respuesta('NO_EXISTE'));
  }
}

describe('CircuitoEnvioRedis (spec 56b, Redis 7)', () => {
  let redis: Redis;
  let otroRedis: Redis;
  let reloj: RelojFijo;
  let registros: Registro[];
  let proveedor: string;

  const circuito = (cliente: Redis) =>
    new CircuitoEnvioRedis(
      cliente,
      reloj,
      new EstadosCircuito(),
      (mensaje, datos) => registros.push({ nivel: 'informar', mensaje, datos }),
      (mensaje, datos) => registros.push({ nivel: 'avisar', mensaje, datos }),
    );

  async function abrirCon(instancia: CircuitoEnvioRedis): Promise<void> {
    for (let envio = 0; envio < MINIMO_ENVIOS_CIRCUITO; envio += 1) await instancia.registrar(proveedor, AMBIENTE, true);
  }

  beforeAll(() => {
    redis = crearClienteRedis(REDIS_URL);
    otroRedis = crearClienteRedis(REDIS_URL);
  });

  afterAll(async () => {
    await redis.quit();
    await otroRedis.quit();
  });

  beforeEach(() => {
    reloj = new RelojFijo();
    registros = [];
    proveedor = `PRUEBA-${randomUUID()}`;
  });

  it('dos instancias comparten el estado: lo que abre una lo ve la otra', async () => {
    const worker1 = circuito(redis);
    const worker2 = circuito(otroRedis);

    await abrirCon(worker1);

    expect(await worker2.permitir(proveedor, AMBIENTE)).toBe(false);
    expect(await worker2.permitir(proveedor, 'PRODUCCION')).toBe(true);
    expect(registros.filter((registro) => registro.mensaje === EVENTOS_LOG_CIRCUITO.abierto)).toHaveLength(1);
  });

  it('los fallos se suman entre workers y con menos de la mitad no abre', async () => {
    const worker1 = circuito(redis);
    const worker2 = circuito(otroRedis);
    for (let envio = 0; envio < 6; envio += 1) await worker1.registrar(proveedor, AMBIENTE, false);
    for (let envio = 0; envio < 4; envio += 1) await worker2.registrar(proveedor, AMBIENTE, true);

    expect(await worker1.permitir(proveedor, AMBIENTE)).toBe(true);

    await worker2.registrar(proveedor, AMBIENTE, true);
    await worker2.registrar(proveedor, AMBIENTE, true);
    expect(await worker1.permitir(proveedor, AMBIENTE)).toBe(false);
  });

  it('en SEMIABIERTO deja pasar una sola prueba; la buena cierra para todos', async () => {
    const worker1 = circuito(redis);
    const worker2 = circuito(otroRedis);
    await abrirCon(worker1);
    reloj.instante = new Date(reloj.instante.getTime() + APERTURA_CIRCUITO_MIN * MINUTO_MS);

    const permisos = await Promise.all([worker1.permitir(proveedor, AMBIENTE), worker2.permitir(proveedor, AMBIENTE)]);
    expect(permisos.filter(Boolean)).toHaveLength(1);

    await worker1.registrar(proveedor, AMBIENTE, false);
    expect(await worker2.permitir(proveedor, AMBIENTE)).toBe(true);
    expect(registros.map((registro) => registro.mensaje)).toContain(EVENTOS_LOG_CIRCUITO.cerrado);
    // La ventana se vació: un fallo después de cerrar no lo reabre.
    await worker2.registrar(proveedor, AMBIENTE, true);
    expect(await worker1.permitir(proveedor, AMBIENTE)).toBe(true);
  });

  it('la prueba mala reabre otros 5 min', async () => {
    const worker = circuito(redis);
    await abrirCon(worker);
    reloj.instante = new Date(reloj.instante.getTime() + APERTURA_CIRCUITO_MIN * MINUTO_MS);
    expect(await worker.permitir(proveedor, AMBIENTE)).toBe(true);

    await worker.registrar(proveedor, AMBIENTE, true);

    expect(await worker.permitir(proveedor, AMBIENTE)).toBe(false);
    reloj.instante = new Date(reloj.instante.getTime() + (APERTURA_CIRCUITO_MIN * MINUTO_MS) - 1);
    expect(await worker.permitir(proveedor, AMBIENTE)).toBe(false);
    reloj.instante = new Date(reloj.instante.getTime() + 1);
    expect(await worker.permitir(proveedor, AMBIENTE)).toBe(true);
  });

  it('con Redis caído se comporta como CERRADO y deja el log, sin credenciales ni URL', async () => {
    const caido = crearClienteRedis(REDIS_INACCESIBLE);
    const worker = circuito(caido);

    expect(await worker.permitir(proveedor, AMBIENTE)).toBe(true);
    await expect(worker.registrar(proveedor, AMBIENTE, true)).resolves.toBeUndefined();

    const avisos = registros.filter((registro) => registro.mensaje === EVENTOS_LOG_CIRCUITO.redisNoDisponible);
    expect(avisos).toHaveLength(2);
    expect(avisos[0]?.datos).toEqual({ proveedor, ambiente: AMBIENTE, error: expect.any(String) });
    expect(JSON.stringify(avisos)).not.toContain('127.0.0.1');
    caido.disconnect();
  });

  describe('PseConCircuito', () => {
    it('con el circuito abierto no llama al proveedor y responde ERROR_TECNICO con CIRCUITO_ABIERTO', async () => {
      const pse = new PseGuionado();
      pse.siguiente = respuesta('ERROR_TECNICO', 'RED');
      const envoltura = new PseConCircuito(proveedor, pse, circuito(redis));
      for (let envio = 0; envio < MINIMO_ENVIOS_CIRCUITO; envio += 1) await envoltura.enviarComprobante(CREDENCIALES, DOCUMENTO);

      expect(await envoltura.enviarComprobante(CREDENCIALES, DOCUMENTO)).toEqual(respuesta('ERROR_TECNICO', CODIGO_CIRCUITO_ABIERTO));
      expect(pse.llamadas).toBe(MINIMO_ENVIOS_CIRCUITO);
    });

    it('los rechazos y las credenciales inválidas no cuentan como fallo', async () => {
      const pse = new PseGuionado();
      const envoltura = new PseConCircuito(proveedor, pse, circuito(redis));
      for (const resultado of ['RECHAZADO', 'CREDENCIAL_INVALIDA', 'ACEPTADO'] as const) {
        pse.siguiente = respuesta(resultado);
        for (let envio = 0; envio < MINIMO_ENVIOS_CIRCUITO; envio += 1) await envoltura.enviarComprobante(CREDENCIALES, DOCUMENTO);
      }

      expect(await circuito(redis).permitir(proveedor, AMBIENTE)).toBe(true);
    });

    it('un CIRCUITO_ABIERTO del breaker en memoria no se cuenta', async () => {
      const pse = new PseGuionado();
      pse.siguiente = respuesta('ERROR_TECNICO', CODIGO_CIRCUITO_ABIERTO);
      const envoltura = new PseConCircuito(proveedor, pse, circuito(redis));
      for (let envio = 0; envio < MINIMO_ENVIOS_CIRCUITO * 2; envio += 1) await envoltura.enviarComprobante(CREDENCIALES, DOCUMENTO);

      expect(pse.llamadas).toBe(MINIMO_ENVIOS_CIRCUITO * 2);
    });
  });
});
