import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { AlertarPlazosIncidentes } from '@vitrina/plataforma/auditoria';
import { REPORTADOR_SIN_ENVIO, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';

export const COLA_PLAZOS_INCIDENTES = 'aud-plazos-incidentes';
export const PROGRAMADOR_PLAZOS_INCIDENTES = 'aud-plazos-incidentes';
/** 15 min: el umbral de 40 h necesita precisión de minutos, no de un día (spec 63). */
export const PLAZOS_INCIDENTES_CADA_MS_DEFECTO = 15 * 60_000;
const NOMBRE_TRABAJO = 'alertar';
/** Un trabajo a la vez: dos corridas en paralelo leerían los mismos umbrales (la versión evita la doble alerta, no el trabajo). */
const CONCURRENCIA = 1;

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/**
 * Spec 63 (TR-RN-048): control de plazos de los incidentes cada `cadaMs` (AUD_PLAZOS_INCIDENTES_CADA_MS). El programador
 * es idempotente por clave: con dos workers queda uno. Las alertas viven en aud.alerta_incidente: si Redis pierde el
 * programador, al volver se reprograma y ninguna alerta se repite ni se pierde.
 */
export class TareaPlazosIncidentes implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly conexion: Redis;
  private readonly cola: Queue;
  private trabajador: Worker | null = null;

  constructor(
    redisUrl: string,
    private readonly cadaMs: number,
    private readonly alertar: Pick<AlertarPlazosIncidentes, 'ejecutar'>,
    private readonly informar: Registrar,
    private readonly avisar: Registrar,
    private readonly reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO,
  ) {
    // maxRetriesPerRequest: null lo exige BullMQ en los Worker.
    this.conexion = new Redis(redisUrl, { maxRetriesPerRequest: null });
    // Solo el nombre del error: el mensaje de ioredis puede traer la URL (RNF-026).
    this.conexion.on('error', (error) => this.avisar('Redis de los plazos de incidentes no disponible', { error: error.name }));
    this.cola = new Queue(COLA_PLAZOS_INCIDENTES, { connection: this.conexion });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.cola.upsertJobScheduler(PROGRAMADOR_PLAZOS_INCIDENTES, { every: this.cadaMs }, { name: NOMBRE_TRABAJO });
    this.trabajador = new Worker(COLA_PLAZOS_INCIDENTES, () => this.revisarPlazos(), { connection: this.conexion, concurrency: CONCURRENCIA });
    // La corrida siguiente lo retoma: no hay reintento del trabajo.
    this.trabajador.on('failed', (_trabajo, error) => {
      this.avisar('Control de plazos de incidentes falló', { error: error.name });
      this.reportador.reportar(error, { cola: COLA_PLAZOS_INCIDENTES });
    });
    this.informar('Control de plazos de incidentes programado', { cola: COLA_PLAZOS_INCIDENTES, cada_ms: this.cadaMs });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.trabajador?.close();
    await this.cola.close();
    this.conexion.disconnect();
  }

  private async revisarPlazos(): Promise<void> {
    const alertados = await this.alertar.ejecutar();
    if (alertados > 0) this.informar('Plazos de incidentes revisados', { alertados });
  }
}
