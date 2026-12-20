import type { Clock, TenantContext } from '@vitrina/plataforma/kernel';
import { BusquedaLimitadaError, DireccionInvalidaError, GeocodificacionNoDisponibleError } from '../domain/errores.js';
import { claveUbicacion, hashCortoDireccion } from './clave-ubicacion.js';
import { actorDe } from './dependencias-cms.js';
import type { CacheUbicaciones } from './ports/cache-ubicaciones.js';
import type { Geocodificador, LugarEncontrado } from './ports/geocodificador.js';
import type { PaisGeocodificacion } from './ports/pais-geocodificacion.js';

export const LARGO_MINIMO_DIRECCION = 5;
export const LARGO_MAXIMO_DIRECCION = 200;
export const BUSQUEDAS_POR_MINUTO = 10;
export const VIGENCIA_CON_RESULTADOS_S = 2_592_000;
export const VIGENCIA_SIN_RESULTADOS_S = 86_400;
export const ESPERA_TURNO_MS = 3_000;
export const PAUSA_TURNO_MS = 250;
export const EVENTO_BUSQUEDA = 'cms.geocodificacion.buscada';

export type RegistroBusqueda = (datos: Record<string, unknown>) => void;

export interface DependenciasBusquedaUbicacion {
  contexto: TenantContext;
  reloj: Clock;
  pais: PaisGeocodificacion;
  /** Sin Redis no hay caché ni turno: no se llama al proveedor. */
  cache: CacheUbicaciones | null;
  /** Sin `GEOCODIFICACION_CONTACTO` el adaptador no se crea. */
  geocodificador: Geocodificador | null;
  registrar: RegistroBusqueda;
  /** Para las pruebas. */
  esperar?: (milisegundos: number) => Promise<void>;
}

const esperarReal = (milisegundos: number) => new Promise<void>((resolver) => setTimeout(resolver, milisegundos));

/**
 * Ubica una dirección escrita en el panel del bloque «Mapa» (84h). Es solo lectura: no abre transacción, no escribe en el
 * outbox ni audita. Los logs nunca llevan el texto de la dirección (RNF-026).
 */
export class BuscarUbicacion {
  private readonly esperar: (milisegundos: number) => Promise<void>;

  constructor(private readonly dependencias: DependenciasBusquedaUbicacion) {
    this.esperar = dependencias.esperar ?? esperarReal;
  }

  async ejecutar(direccionEscrita: string): Promise<LugarEncontrado[]> {
    const inicio = this.dependencias.reloj.now().getTime();
    const direccion = validarDireccion(direccionEscrita);
    const { cache, geocodificador } = this.dependencias;
    if (!cache || !geocodificador) throw new GeocodificacionNoDisponibleError();

    const pais = await this.dependencias.pais.actual();
    await this.contarBusquedaDelUsuario(cache);
    const clave = claveUbicacion(pais, direccion);
    const enCache = await conRedis(() => cache.leer(clave));
    if (enCache) return this.registrarBusqueda(direccion, enCache, true, inicio);

    await this.esperarTurno(cache);
    const lugares = await geocodificador.buscar(direccion, pais);
    await conRedis(() => cache.guardar(clave, lugares, lugares.length > 0 ? VIGENCIA_CON_RESULTADOS_S : VIGENCIA_SIN_RESULTADOS_S));
    return this.registrarBusqueda(direccion, lugares, false, inicio);
  }

  private async contarBusquedaDelUsuario(cache: CacheUbicaciones): Promise<void> {
    const busquedas = await conRedis(() => cache.contarBusqueda(actorDe(this.dependencias.contexto)));
    if (busquedas > BUSQUEDAS_POR_MINUTO) throw new BusquedaLimitadaError();
  }

  /** Un pedido por segundo a toda la plataforma: se reintenta cada 250 ms hasta 3 s. */
  private async esperarTurno(cache: CacheUbicaciones): Promise<void> {
    const limite = this.dependencias.reloj.now().getTime() + ESPERA_TURNO_MS;
    while (!(await conRedis(() => cache.tomarTurno()))) {
      if (this.dependencias.reloj.now().getTime() >= limite) throw new BusquedaLimitadaError();
      await this.esperar(PAUSA_TURNO_MS);
    }
  }

  private registrarBusqueda(direccion: string, lugares: LugarEncontrado[], desdeCache: boolean, inicio: number): LugarEncontrado[] {
    this.dependencias.registrar({
      evento: EVENTO_BUSQUEDA,
      desde_cache: desdeCache,
      resultados: lugares.length,
      duracion_ms: this.dependencias.reloj.now().getTime() - inicio,
      direccion_hash: hashCortoDireccion(direccion),
    });
    return lugares;
  }
}

function validarDireccion(direccionEscrita: string): string {
  const direccion = direccionEscrita.trim();
  if (direccion.length < LARGO_MINIMO_DIRECCION || direccion.length > LARGO_MAXIMO_DIRECCION) {
    throw new DireccionInvalidaError(LARGO_MINIMO_DIRECCION, LARGO_MAXIMO_DIRECCION);
  }
  return direccion;
}

/** Redis caído o lento es «no disponible»: sin turno no se puede garantizar el tope del proveedor. */
async function conRedis<T>(operacion: () => Promise<T>): Promise<T> {
  try {
    return await operacion();
  } catch {
    throw new GeocodificacionNoDisponibleError();
  }
}
