import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { AlertarPlazosArco } from '@vitrina/plataforma/auditoria';
import { REPORTADOR_SIN_ENVIO, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';

export const COLA_PLAZOS_ARCO = 'aud-plazos-arco';
export const PROGRAMADOR_PLAZOS_ARCO = 'aud-plazos-arco';
/** Todos los días a las 07:00 de Lima: los umbrales son en días hábiles, no en horas (spec 64). */
export const PATRON_PLAZOS_ARCO_DEFECTO = '0 7 * * *';
export const ZONA_PLAZOS_ARCO = 'America/Lima';
const NOMBRE_TRABAJO = 'alertar';
/** Un trabajo a la vez: dos corridas en paralelo leerían los mismos umbrales (la versión evita la doble alerta, no el trabajo). */
const CONCURRENCIA = 1;

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/**
 * Spec 64 (TR-RNF-116): alertas al 50 % y 80 % del plazo de las solicitudes ARCO, una vez al día (AUD_PLAZOS_ARCO_CRON).
 * El programador es idempotente por clave: con dos workers queda uno. Las alertas viven en aud.alerta_arco: si Redis
 * pierde el programador, al volver se reprograma y ninguna alerta se repite ni se pierde.
 */
export class TareaPlazosArco implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly conexion: Redis;
  private readonly cola: Queue;
  private trabajador: Worker | null = null;

  constructor(
    redisUrl: string,
    private readonly patron: string,
    private readonly alertar: Pick<AlertarPlazosArco, 'ejecutar'>,
    private readonly informar: Registrar,
    private readonly avisar: Registrar,
    private readonly reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO,
  ) {
    // maxRetriesPerRequest: null lo exige BullMQ en los Worker.
    this.conexion = new Redis(redisUrl, { maxRetriesPerRequest: null });
    // Solo el nombre del error: el mensaje de ioredis puede traer la URL (RNF-026).
    this.conexion.on('error', (error) => this.avisar('Redis de los plazos ARCO no disponible', { error: error.name }));
    this.cola = new Queue(COLA_PLAZOS_ARCO, { connection: this.conexion });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.cola.upsertJobScheduler(PROGRAMADOR_PLAZOS_ARCO, { pattern: this.patron, tz: ZONA_PLAZOS_ARCO }, { name: NOMBRE_TRABAJO });
    this.trabajador = new Worker(COLA_PLAZOS_ARCO, () => this.revisarPlazos(), { connection: this.conexion, concurrency: CONCURRENCIA });
    // La corrida siguiente lo retoma: no hay reintento del trabajo.
    this.trabajador.on('failed', (_trabajo, error) => {
      this.avisar('Control de plazos ARCO falló', { error: error.name });
      this.reportador.reportar(error, { cola: COLA_PLAZOS_ARCO });
    });
    this.informar('Control de plazos ARCO programado', { patron: this.patron, zona: ZONA_PLAZOS_ARCO });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.trabajador?.close();
    await this.cola.close();
    this.conexion.disconnect();
  }

  private async revisarPlazos(): Promise<void> {
    const alertadas = await this.alertar.ejecutar();
    if (alertadas > 0) this.informar('Plazos ARCO revisados', { alertadas });
  }
}
