import type { Clock } from '@vitrina/plataforma/kernel';
import type { Redis } from 'ioredis';
import type { CircuitoEnvio } from '../../application/ports/circuito-envio.js';
import {
  estadoSiguiente,
  SIN_CONTADORES,
  VENTANA_CIRCUITO_MIN,
  type ContadoresCircuito,
  type EstadoCircuito,
  type SituacionCircuito,
} from '../../domain/envio/circuito.js';
import type { AmbienteEmisor } from '../../domain/estado-emisor.js';
import type { EstadosCircuito } from '../metricas-circuito.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export const EVENTOS_LOG_CIRCUITO = {
  abierto: 'fe.circuito.abierto',
  cerrado: 'fe.circuito.cerrado',
  redisNoDisponible: 'fe.circuito.redis_no_disponible',
} as const;

const PREFIJO_CLAVE = 'fe:circuito';
const MILISEGUNDOS_POR_MINUTO = 60_000;
const SEGUNDOS_POR_MINUTO = 60;
/** Un balde vive un minuto más que la ventana: al leerla, los cinco baldes siguen ahí. */
const VIDA_BALDE_SEG = (VENTANA_CIRCUITO_MIN + 1) * SEGUNDOS_POR_MINUTO;
/** Más que el timeout de SUNAT (15 s): si el worker de la prueba muere, otro la toma al vencer. */
export const VIDA_PRUEBA_MS = 30_000;
const MARCA_PRUEBA = '1';

interface ClavesCircuito {
  abiertoEn: string;
  prueba: string;
  envios: (minuto: number) => string;
  fallos: (minuto: number) => string;
}

/** Sin datos del tenant: solo el proveedor y el ambiente. */
function clavesDe(proveedor: string, ambiente: AmbienteEmisor): ClavesCircuito {
  const base = `${PREFIJO_CLAVE}:${proveedor}:${ambiente}`;
  return {
    abiertoEn: `${base}:abierto_en`,
    prueba: `${base}:prueba`,
    envios: (minuto) => `${base}:envios:${minuto}`,
    fallos: (minuto) => `${base}:fallos:${minuto}`,
  };
}

function minutoDe(ahora: Date): number {
  return Math.floor(ahora.getTime() / MILISEGUNDOS_POR_MINUTO);
}

/** Los minutos de la ventana que termina en `ahora`, el actual incluido. */
function minutosDeLaVentana(ahora: Date): number[] {
  const actual = minutoDe(ahora);
  return Array.from({ length: VENTANA_CIRCUITO_MIN }, (_, desplazamiento) => actual - desplazamiento);
}

function sumar(valores: (string | null)[]): number {
  return valores.reduce((total, valor) => total + Number(valor ?? 0), 0);
}

/** Solo el nombre: el mensaje de ioredis puede traer la URL con su clave (TR-RNF-026). */
function nombreDe(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/**
 * El circuito en Redis (spec 56b). Abierto si existe `abierto_en`; el paso a SEMIABIERTO se deduce del tiempo, sin
 * escribirlo, así dos workers no compiten por la transición. La única prueba se toma con `SET NX` de vida corta.
 * La ventana son cinco baldes de un minuto con `INCR` y expiración. Con Redis caído, CERRADO y log.
 */
export class CircuitoEnvioRedis implements CircuitoEnvio {
  constructor(
    private readonly redis: Redis,
    private readonly reloj: Clock,
    private readonly estados: EstadosCircuito,
    private readonly informar: Registrar,
    private readonly avisar: Registrar,
  ) {}

  async permitir(proveedor: string, ambiente: AmbienteEmisor): Promise<boolean> {
    try {
      const claves = clavesDe(proveedor, ambiente);
      const estado = await this.estadoVigente(claves, proveedor, ambiente);
      if (estado === 'CERRADO') return true;
      if (estado === 'ABIERTO') return false;
      return await this.tomarPrueba(claves);
    } catch (error) {
      this.avisarRedisNoDisponible(proveedor, ambiente, error);
      return true;
    }
  }

  async registrar(proveedor: string, ambiente: AmbienteEmisor, fueFalloTecnico: boolean): Promise<void> {
    try {
      const claves = clavesDe(proveedor, ambiente);
      const estado = await this.estadoVigente(claves, proveedor, ambiente);
      if (estado === 'CERRADO') return await this.contarEnvio(claves, proveedor, ambiente, fueFalloTecnico);
      if (estado === 'SEMIABIERTO') return await this.resolverPrueba(claves, proveedor, ambiente, fueFalloTecnico);
      // ABIERTO: un envío que salió antes de abrir no cambia nada.
    } catch (error) {
      this.avisarRedisNoDisponible(proveedor, ambiente, error);
    }
  }

  private async estadoVigente(claves: ClavesCircuito, proveedor: string, ambiente: AmbienteEmisor): Promise<EstadoCircuito> {
    const estado = estadoSiguiente(SIN_CONTADORES, await this.situacion(claves), this.reloj.now());
    this.estados.anotar(proveedor, ambiente, estado);
    return estado;
  }

  private async situacion(claves: ClavesCircuito): Promise<SituacionCircuito> {
    await this.conectar();
    const abiertoEn = await this.redis.get(claves.abiertoEn);
    return abiertoEn === null ? { estado: 'CERRADO', abiertoEn: null } : { estado: 'ABIERTO', abiertoEn: new Date(Number(abiertoEn)) };
  }

  private async tomarPrueba(claves: ClavesCircuito): Promise<boolean> {
    return (await this.redis.set(claves.prueba, MARCA_PRUEBA, 'PX', VIDA_PRUEBA_MS, 'NX')) !== null;
  }

  private async contarEnvio(claves: ClavesCircuito, proveedor: string, ambiente: AmbienteEmisor, fueFalloTecnico: boolean): Promise<void> {
    const ahora = this.reloj.now();
    const minuto = minutoDe(ahora);
    const conteo = this.redis.multi().incr(claves.envios(minuto)).expire(claves.envios(minuto), VIDA_BALDE_SEG);
    if (fueFalloTecnico) conteo.incr(claves.fallos(minuto)).expire(claves.fallos(minuto), VIDA_BALDE_SEG);
    await conteo.exec();
    if (!fueFalloTecnico) return;
    const contadores = await this.contadoresDeLaVentana(claves, ahora);
    if (estadoSiguiente(contadores, { estado: 'CERRADO', abiertoEn: null }, ahora) === 'ABIERTO') {
      await this.abrir(claves, proveedor, ambiente, contadores);
    }
  }

  private async contadoresDeLaVentana(claves: ClavesCircuito, ahora: Date): Promise<ContadoresCircuito> {
    const minutos = minutosDeLaVentana(ahora);
    const envios = await this.redis.mget(minutos.map(claves.envios));
    const fallos = await this.redis.mget(minutos.map(claves.fallos));
    return { envios: sumar(envios), fallos: sumar(fallos) };
  }

  /** `NX`: si dos workers ven el umbral a la vez, abre uno solo y sale un solo log. */
  private async abrir(claves: ClavesCircuito, proveedor: string, ambiente: AmbienteEmisor, contadores: ContadoresCircuito): Promise<void> {
    const abrio = await this.redis.set(claves.abiertoEn, String(this.reloj.now().getTime()), 'NX');
    if (abrio === null) return;
    this.estados.anotar(proveedor, ambiente, 'ABIERTO');
    this.informar(EVENTOS_LOG_CIRCUITO.abierto, { proveedor, ambiente, ...contadores });
  }

  private async resolverPrueba(claves: ClavesCircuito, proveedor: string, ambiente: AmbienteEmisor, fueFalloTecnico: boolean): Promise<void> {
    const ahora = this.reloj.now();
    const situacion: SituacionCircuito = { estado: 'SEMIABIERTO', abiertoEn: null };
    const siguiente = estadoSiguiente(SIN_CONTADORES, situacion, ahora, fueFalloTecnico ? 'FALLO' : 'EXITO');
    if (siguiente === 'ABIERTO') return this.reabrir(claves, proveedor, ambiente, ahora);
    return this.cerrar(claves, proveedor, ambiente, ahora);
  }

  private async reabrir(claves: ClavesCircuito, proveedor: string, ambiente: AmbienteEmisor, ahora: Date): Promise<void> {
    await this.redis.multi().set(claves.abiertoEn, String(ahora.getTime())).del(claves.prueba).exec();
    this.estados.anotar(proveedor, ambiente, 'ABIERTO');
    this.informar(EVENTOS_LOG_CIRCUITO.abierto, { proveedor, ambiente, prueba: 'FALLO' });
  }

  /** Cerrar vacía la ventana: los fallos de la caída no deben reabrirlo con el primer fallo siguiente. */
  private async cerrar(claves: ClavesCircuito, proveedor: string, ambiente: AmbienteEmisor, ahora: Date): Promise<void> {
    const minutos = minutosDeLaVentana(ahora);
    await this.redis.del(claves.abiertoEn, claves.prueba, ...minutos.map(claves.envios), ...minutos.map(claves.fallos));
    this.estados.anotar(proveedor, ambiente, 'CERRADO');
    this.informar(EVENTOS_LOG_CIRCUITO.cerrado, { proveedor, ambiente });
  }

  private avisarRedisNoDisponible(proveedor: string, ambiente: AmbienteEmisor, error: unknown): void {
    this.avisar(EVENTOS_LOG_CIRCUITO.redisNoDisponible, { proveedor, ambiente, error: nombreDe(error) });
  }

  /** lazyConnect: la primera llamada abre la conexión; después ioredis reconecta solo. */
  private async conectar(): Promise<void> {
    if (this.redis.status === 'wait') await this.redis.connect();
  }
}
