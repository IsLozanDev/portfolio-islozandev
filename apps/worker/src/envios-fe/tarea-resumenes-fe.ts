import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import {
  NOMBRE_COLA_RESUMENES_FE,
  TRABAJOS_RESUMENES_FE,
  type BarrerResumenes,
  type ConsultarTicket,
  type EnviarDocumentoAsincrono,
  type TrabajoResumenFe,
} from '@vitrina/plataforma/comprobantes';
import { REPORTADOR_SIN_ENVIO, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export const PROGRAMADOR_BARRIDO_RESUMENES = 'fe-resumenes-barrido';
/** Un trabajo a la vez: el barrido y el envío de un mismo emisor no compiten por su fila ni por el correlativo. */
const CONCURRENCIA = 1;

/**
 * Spec 55: en la cola `fe-resumenes`, el barrido cada `cadaMs` (FE_RESUMEN_CADA_MS) que genera, envía y consulta los
 * resúmenes diarios y las comunicaciones de baja; el envío de una baja al instante (consumidor de
 * `fe.baja.solicitada`) y la consulta del ticket a un minuto. El estado vive en fe.resumen_diario y
 * fe.comunicacion_baja: si Redis pierde un trabajo, el barrido siguiente lo retoma (TR-RNF-105).
 */
export class TareaResumenesFe implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly conexion: Redis;
  private readonly cola: Queue;
  private trabajador: Worker | null = null;

  constructor(
    redisUrl: string,
    private readonly cadaMs: number,
    private readonly barrer: Pick<BarrerResumenes, 'ejecutar'>,
    private readonly enviar: Pick<EnviarDocumentoAsincrono, 'ejecutar'>,
    private readonly consultar: Pick<ConsultarTicket, 'ejecutar'>,
    private readonly informar: Registrar,
    private readonly avisar: Registrar,
    private readonly reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO,
  ) {
    // maxRetriesPerRequest: null lo exige BullMQ en los Worker.
    this.conexion = new Redis(redisUrl, { maxRetriesPerRequest: null });
    // Solo el nombre del error: el mensaje de ioredis puede traer la URL (RNF-026).
    this.conexion.on('error', (error) => this.avisar('Redis de los resúmenes de FE no disponible', { error: error.name }));
    this.cola = new Queue(NOMBRE_COLA_RESUMENES_FE, { connection: this.conexion });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.cola.upsertJobScheduler(PROGRAMADOR_BARRIDO_RESUMENES, { every: this.cadaMs }, { name: TRABAJOS_RESUMENES_FE.barrer });
    this.trabajador = new Worker(NOMBRE_COLA_RESUMENES_FE, (trabajo) => this.procesar(trabajo), { connection: this.conexion, concurrency: CONCURRENCIA });
    // El barrido siguiente lo retoma: no hay reintento del trabajo.
    this.trabajador.on('failed', (trabajo, error) => {
      this.avisar('Trabajo de resúmenes de FE falló', { trabajo: trabajo?.name, error: error.name });
      this.reportador.reportar(error, { cola: NOMBRE_COLA_RESUMENES_FE });
    });
    this.informar('Resúmenes de FE listos', { cola: NOMBRE_COLA_RESUMENES_FE, cada_ms: this.cadaMs });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.trabajador?.close();
    await this.cola.close();
    this.conexion.disconnect();
  }

  procesar(trabajo: Pick<Job<TrabajoResumenFe>, 'name' | 'data'>): Promise<void> {
    switch (trabajo.name) {
      case TRABAJOS_RESUMENES_FE.enviar:
        return this.enviar.ejecutar(trabajo.data);
      case TRABAJOS_RESUMENES_FE.consultar:
        return this.consultar.ejecutar(trabajo.data);
      default:
        return this.barrerResumenes();
    }
  }

  private async barrerResumenes(): Promise<void> {
    const { emisores, fallidos } = await this.barrer.ejecutar();
    if (emisores > 0) this.informar('Resúmenes de FE barridos', { emisores, fallidos });
  }
}
