import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { BarrerReintentosEnvio } from '@vitrina/plataforma/comprobantes';
import { REPORTADOR_SIN_ENVIO, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export const NOMBRE_COLA_REINTENTOS_FE = 'fe-reintentos';
export const PROGRAMADOR_BARRIDO_REINTENTOS = 'fe-reintentos-barrido';
export const NOMBRE_TRABAJO_BARRIDO = 'barrer';
/** Un barrido a la vez: dos en paralelo leerían los mismos debidos (el jobId evita el doble envío, no el trabajo). */
const CONCURRENCIA = 1;

/**
 * Spec 56: barrido del calendario de reintentos de envío cada `cadaMs` (FE_REINTENTOS_CADA_MS). El programador es
 * idempotente por clave. El calendario vive en fe.reintento_envio: si Redis pierde el programador, al volver se
 * reprograma y los debidos siguen ahí (TR-RNF-105).
 */
export class TareaReintentosFe implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly conexion: Redis;
  private readonly cola: Queue;
  private trabajador: Worker | null = null;

  constructor(
    redisUrl: string,
    private readonly cadaMs: number,
    private readonly barrer: Pick<BarrerReintentosEnvio, 'ejecutar'>,
    private readonly informar: Registrar,
    private readonly avisar: Registrar,
    private readonly reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO,
  ) {
    // maxRetriesPerRequest: null lo exige BullMQ en los Worker.
    this.conexion = new Redis(redisUrl, { maxRetriesPerRequest: null });
    // Solo el nombre del error: el mensaje de ioredis puede traer la URL (RNF-026).
    this.conexion.on('error', (error) => this.avisar('Redis de los reintentos de FE no disponible', { error: error.name }));
    this.cola = new Queue(NOMBRE_COLA_REINTENTOS_FE, { connection: this.conexion });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.cola.upsertJobScheduler(PROGRAMADOR_BARRIDO_REINTENTOS, { every: this.cadaMs }, { name: NOMBRE_TRABAJO_BARRIDO });
    this.trabajador = new Worker(NOMBRE_COLA_REINTENTOS_FE, () => this.barrerReintentos(), { connection: this.conexion, concurrency: CONCURRENCIA });
    // El barrido siguiente lo retoma: no hay reintento del trabajo.
    this.trabajador.on('failed', (_trabajo, error) => {
      this.avisar('Barrido de reintentos de FE falló', { error: error.name });
      this.reportador.reportar(error, { cola: NOMBRE_COLA_REINTENTOS_FE });
    });
    this.informar('Barrido de reintentos de FE listo', { cola: NOMBRE_COLA_REINTENTOS_FE, cada_ms: this.cadaMs });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.trabajador?.close();
    await this.cola.close();
    this.conexion.disconnect();
  }

  private async barrerReintentos(): Promise<void> {
    const { encolados, alertados } = await this.barrer.ejecutar();
    if (encolados > 0 || alertados > 0) this.informar('Reintentos de FE barridos', { encolados, alertados });
  }
}
