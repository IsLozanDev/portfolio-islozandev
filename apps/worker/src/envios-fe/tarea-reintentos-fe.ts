import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import type { BarrerReintentosEnvio, RecuperarCdrFaltante } from '@vitrina/plataforma/comprobantes';
import { REPORTADOR_SIN_ENVIO, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export const NOMBRE_COLA_REINTENTOS_FE = 'fe-reintentos';
export const PROGRAMADOR_BARRIDO_REINTENTOS = 'fe-reintentos-barrido';
export const NOMBRE_TRABAJO_BARRIDO = 'barrer';
/** Spec 56b: el CDR que faltó se busca cada hora; si sigue sin CDR, en la hora siguiente. */
export const PROGRAMADOR_CDR_FALTANTE = 'fe-reintentos-cdr-faltante';
export const NOMBRE_TRABAJO_CDR_FALTANTE = 'recuperar-cdr';
export const CDR_FALTANTE_CADA_MS = 60 * 60_000;
/** Un trabajo a la vez: dos barridos en paralelo leerían los mismos debidos (el jobId evita el doble envío, no el trabajo). */
const CONCURRENCIA = 1;

/**
 * Spec 56: barrido del calendario de reintentos de envío cada `cadaMs` (FE_REINTENTOS_CADA_MS). Spec 56b: en la
 * misma cola, la recuperación horaria del CDR que faltó. Los programadores son idempotentes por clave. El calendario
 * vive en fe.reintento_envio y los comprobantes sin CDR en fe.comprobante: si Redis pierde los programadores, al
 * volver se reprograman y nada se pierde (TR-RNF-105).
 */
export class TareaReintentosFe implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly conexion: Redis;
  private readonly cola: Queue;
  private trabajador: Worker | null = null;

  constructor(
    redisUrl: string,
    private readonly cadaMs: number,
    private readonly barrer: Pick<BarrerReintentosEnvio, 'ejecutar'>,
    private readonly recuperarCdr: Pick<RecuperarCdrFaltante, 'ejecutar'>,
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
    await this.cola.upsertJobScheduler(PROGRAMADOR_CDR_FALTANTE, { every: CDR_FALTANTE_CADA_MS }, { name: NOMBRE_TRABAJO_CDR_FALTANTE });
    this.trabajador = new Worker(NOMBRE_COLA_REINTENTOS_FE, (trabajo) => this.procesar(trabajo), { connection: this.conexion, concurrency: CONCURRENCIA });
    // El barrido siguiente lo retoma: no hay reintento del trabajo.
    this.trabajador.on('failed', (trabajo, error) => {
      this.avisar('Barrido de reintentos de FE falló', { trabajo: trabajo?.name, error: error.name });
      this.reportador.reportar(error, { cola: NOMBRE_COLA_REINTENTOS_FE });
    });
    this.informar('Barrido de reintentos de FE listo', { cola: NOMBRE_COLA_REINTENTOS_FE, cada_ms: this.cadaMs, cdr_faltante_cada_ms: CDR_FALTANTE_CADA_MS });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.trabajador?.close();
    await this.cola.close();
    this.conexion.disconnect();
  }

  private procesar(trabajo: Pick<Job, 'name'>): Promise<void> {
    return trabajo.name === NOMBRE_TRABAJO_CDR_FALTANTE ? this.recuperarCdrFaltante() : this.barrerReintentos();
  }

  private async barrerReintentos(): Promise<void> {
    const { encolados, alertados } = await this.barrer.ejecutar();
    if (encolados > 0 || alertados > 0) this.informar('Reintentos de FE barridos', { encolados, alertados });
  }

  private async recuperarCdrFaltante(): Promise<void> {
    const { consultados, recuperados } = await this.recuperarCdr.ejecutar();
    if (consultados > 0) this.informar('CDR faltantes de FE buscados', { consultados, recuperados });
  }
}
