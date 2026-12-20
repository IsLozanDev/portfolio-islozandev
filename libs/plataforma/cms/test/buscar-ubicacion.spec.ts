import type { Clock, TenantContext } from '@vitrina/plataforma/kernel';
import {
  BUSQUEDAS_POR_MINUTO,
  BuscarUbicacion,
  EVENTO_BUSQUEDA,
  VIGENCIA_CON_RESULTADOS_S,
  VIGENCIA_SIN_RESULTADOS_S,
  type DependenciasBusquedaUbicacion,
} from '../src/application/buscar-ubicacion.js';
import { claveUbicacion } from '../src/application/clave-ubicacion.js';
import type { CacheUbicaciones } from '../src/application/ports/cache-ubicaciones.js';
import type { Geocodificador, LugarEncontrado } from '../src/application/ports/geocodificador.js';
import { BusquedaLimitadaError, DireccionInvalidaError, GeocodificacionNoDisponibleError } from '../src/domain/errores.js';

const ANA = '84000000-0000-7000-8000-000000000901';
const DIRECCION = 'Av. La Mar 1234, Miraflores';
const LA_MAR: LugarEncontrado = { nombre: '1234, Avenida La Mar, Miraflores, Lima, Perú', latitud: -12.116583, longitud: -77.043215 };

/** Caché en memoria con un reloj compartido: el turno vence a los 1000 ms, como en Redis. */
class CacheEnMemoria implements CacheUbicaciones {
  readonly guardados = new Map<string, { lugares: LugarEncontrado[]; vigenciaSegundos: number }>();
  readonly busquedas = new Map<string, number>();
  turnoHasta = 0;
  turnosTomados = 0;

  constructor(private readonly reloj: RelojDePrueba) {}

  async leer(clave: string) {
    return this.guardados.get(clave)?.lugares ?? null;
  }

  async guardar(clave: string, lugares: LugarEncontrado[], vigenciaSegundos: number) {
    this.guardados.set(clave, { lugares, vigenciaSegundos });
  }

  async tomarTurno() {
    if (this.reloj.ms < this.turnoHasta) return false;
    this.turnoHasta = this.reloj.ms + 1_000;
    this.turnosTomados += 1;
    return true;
  }

  async contarBusqueda(usuarioId: string) {
    const conteo = (this.busquedas.get(usuarioId) ?? 0) + 1;
    this.busquedas.set(usuarioId, conteo);
    return conteo;
  }
}

class RelojDePrueba implements Clock {
  ms = Date.parse('2026-12-20T15:00:00Z');
  now() {
    return new Date(this.ms);
  }
}

class GeocodificadorDePrueba implements Geocodificador {
  readonly pedidos: { direccion: string; pais: string; enMs: number }[] = [];
  respuesta: () => Promise<LugarEncontrado[]> = async () => [LA_MAR];

  constructor(private readonly reloj: RelojDePrueba) {}

  async buscar(direccion: string, pais: string) {
    this.pedidos.push({ direccion, pais, enMs: this.reloj.ms });
    return this.respuesta();
  }
}

const contexto: TenantContext = { current: () => ({ tenantId: 'tenant-a', actorId: ANA }), run: (_alcance, trabajo) => trabajo() } as TenantContext;

function preparar(cambios: Partial<DependenciasBusquedaUbicacion> = {}) {
  const reloj = new RelojDePrueba();
  const cache = new CacheEnMemoria(reloj);
  const geocodificador = new GeocodificadorDePrueba(reloj);
  const registros: Record<string, unknown>[] = [];
  const esperas: number[] = [];
  const buscar = new BuscarUbicacion({
    contexto,
    reloj,
    pais: { actual: async () => 'pe' },
    cache,
    geocodificador,
    registrar: (datos) => registros.push(datos),
    esperar: async (milisegundos) => {
      esperas.push(milisegundos);
      reloj.ms += milisegundos;
    },
    ...cambios,
  });
  return { buscar, reloj, cache, geocodificador, registros, esperas };
}

describe('BuscarUbicacion (84h)', () => {
  it('busca en el país del parámetro, guarda 30 días y registra sin el texto de la dirección', async () => {
    const { buscar, cache, geocodificador, registros } = preparar({ pais: { actual: async () => 'cl' } });

    expect(await buscar.ejecutar(`  ${DIRECCION} `)).toEqual([LA_MAR]);
    expect(geocodificador.pedidos.map(({ direccion, pais }) => [direccion, pais])).toEqual([[DIRECCION, 'cl']]);
    expect(cache.guardados.get(claveUbicacion('cl', DIRECCION))?.vigenciaSegundos).toBe(VIGENCIA_CON_RESULTADOS_S);
    expect(registros).toEqual([{ evento: EVENTO_BUSQUEDA, desde_cache: false, resultados: 1, duracion_ms: expect.any(Number), direccion_hash: expect.stringMatching(/^[0-9a-f]{8}$/) }]);
    expect(JSON.stringify(registros).toLowerCase()).not.toContain('mar');
  });

  it('sin resultados guarda la lista vacía un día', async () => {
    const { buscar, cache, geocodificador } = preparar();
    geocodificador.respuesta = async () => [];

    expect(await buscar.ejecutar(DIRECCION)).toEqual([]);
    expect(cache.guardados.get(claveUbicacion('pe', DIRECCION))?.vigenciaSegundos).toBe(VIGENCIA_SIN_RESULTADOS_S);
  });

  it('la misma dirección con otras mayúsculas o espacios sale de la caché, sin turno ni proveedor', async () => {
    const { buscar, cache, geocodificador, registros } = preparar();
    await buscar.ejecutar(DIRECCION);

    expect(await buscar.ejecutar('  AV. LA MAR   1234, miraflores')).toEqual([LA_MAR]);
    expect(geocodificador.pedidos).toHaveLength(1);
    expect(cache.turnosTomados).toBe(1);
    expect(registros.map((registro) => registro.desde_cache)).toEqual([false, true]);
  });

  it('con el turno ocupado espera de a 250 ms: el segundo pedido llega al menos 1 s después del primero', async () => {
    const { buscar, geocodificador, esperas } = preparar();
    await buscar.ejecutar(DIRECCION);
    await buscar.ejecutar('Jr. de la Unión 300, Lima');

    const [primero, segundo] = geocodificador.pedidos;
    expect(segundo.enMs - primero.enMs).toBeGreaterThanOrEqual(1_000);
    expect(esperas).toEqual([250, 250, 250, 250]);
  });

  it('si el turno sigue ocupado 3 s responde BUSQUEDA_LIMITADA y no llama al proveedor', async () => {
    const { buscar, cache, geocodificador, esperas } = preparar();
    cache.tomarTurno = async () => false;

    await expect(buscar.ejecutar(DIRECCION)).rejects.toBeInstanceOf(BusquedaLimitadaError);
    expect(esperas.reduce((total, espera) => total + espera, 0)).toBe(3_000);
    expect(geocodificador.pedidos).toEqual([]);
  });

  it('la búsqueda 11 del minuto da BUSQUEDA_LIMITADA, también si estaba en caché', async () => {
    const { buscar, geocodificador } = preparar();
    for (let busqueda = 0; busqueda < BUSQUEDAS_POR_MINUTO; busqueda += 1) await buscar.ejecutar(DIRECCION);

    await expect(buscar.ejecutar(DIRECCION)).rejects.toBeInstanceOf(BusquedaLimitadaError);
    expect(geocodificador.pedidos).toHaveLength(1);
  });

  it.each([
    ['menos de 5 caracteres', '  Av. '],
    ['más de 200 caracteres', 'a'.repeat(201)],
  ])('una dirección con %s da DIRECCION_INVALIDA', async (_caso, direccion) => {
    const { buscar, geocodificador } = preparar();
    await expect(buscar.ejecutar(direccion)).rejects.toBeInstanceOf(DireccionInvalidaError);
    expect(geocodificador.pedidos).toEqual([]);
  });

  it('sin contacto (sin geocodificador) responde no disponible', async () => {
    const { buscar } = preparar({ geocodificador: null });
    await expect(buscar.ejecutar(DIRECCION)).rejects.toBeInstanceOf(GeocodificacionNoDisponibleError);
  });

  it('sin Redis configurado responde no disponible', async () => {
    const { buscar, geocodificador } = preparar({ cache: null });
    await expect(buscar.ejecutar(DIRECCION)).rejects.toBeInstanceOf(GeocodificacionNoDisponibleError);
    expect(geocodificador.pedidos).toEqual([]);
  });

  it.each(['contarBusqueda', 'leer', 'tomarTurno'] as const)('con Redis caído en %s responde no disponible y no llama al proveedor', async (metodo) => {
    const { buscar, cache, geocodificador } = preparar();
    cache[metodo] = async () => Promise.reject(new Error('Connection is closed.'));

    await expect(buscar.ejecutar(DIRECCION)).rejects.toBeInstanceOf(GeocodificacionNoDisponibleError);
    expect(geocodificador.pedidos).toEqual([]);
  });

  it('si el proveedor falla no guarda nada en la caché', async () => {
    const { buscar, cache, geocodificador } = preparar();
    geocodificador.respuesta = async () => Promise.reject(new GeocodificacionNoDisponibleError());

    await expect(buscar.ejecutar(DIRECCION)).rejects.toBeInstanceOf(GeocodificacionNoDisponibleError);
    expect(cache.guardados.size).toBe(0);
  });
});
