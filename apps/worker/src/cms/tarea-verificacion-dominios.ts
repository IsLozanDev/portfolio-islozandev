import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { ResultadoVerificacionDominios, VerificarDominiosPendientes } from '@vitrina/plataforma/cms';
import { REPORTADOR_SIN_ENVIO, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';

export const COLA_VERIFICACION_DOMINIOS = 'cms-verificacion-dominios';
export const PROGRAMADOR_VERIFICACION_DOMINIOS = 'cms-verificacion-dominios';
const NOMBRE_TRABAJO = 'verificar';

type Informar = (mensaje: string, datos: Record<string, unknown>) => void;

/**
 * Verifica los dominios propios pendientes cada `cadaMs` (spec 83). Mismo patrón que TareaVencimientoSoporte: el
 * programador es idempotente por clave y la tarea también; sin reintentos, la siguiente corrida retoma.
 */
export class TareaVerificacionDominios implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly conexion: Redis;
  private readonly cola: Queue;
  private trabajador: Worker | null = null;

  constructor(
    redisUrl: string,
    private readonly cadaMs: number,
    private readonly verificar: Pick<VerificarDominiosPendientes, 'ejecutar'>,
    private readonly informar: Informar,
    private readonly avisar: Informar,
    private readonly reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO,
  ) {
    // maxRetriesPerRequest: null lo exige BullMQ en los Worker.
    this.conexion = new Redis(redisUrl, { maxRetriesPerRequest: null });
    // Solo el nombre del error: el mensaje de ioredis puede traer la URL (RNF-026).
    this.conexion.on('error', (error) => this.avisar('Redis de verificación de dominios no disponible', { error: error.name }));
    this.cola = new Queue(COLA_VERIFICACION_DOMINIOS, { connection: this.conexion });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.cola.upsertJobScheduler(PROGRAMADOR_VERIFICACION_DOMINIOS, { every: this.cadaMs }, { name: NOMBRE_TRABAJO });
    this.trabajador = new Worker(COLA_VERIFICACION_DOMINIOS, () => this.verificar.ejecutar(), { connection: this.conexion });
    this.trabajador.on('completed', (_trabajo, resultado: ResultadoVerificacionDominios) => {
      if (resultado.activados > 0 || resultado.vencidos > 0 || resultado.fallidos > 0) this.informar('Dominios propios verificados', { ...resultado });
    });
    this.trabajador.on('failed', (_trabajo, error) => {
      this.avisar('Tarea de verificación de dominios falló', { error: error.name });
      this.reportador.reportar(error, { cola: COLA_VERIFICACION_DOMINIOS });
    });
    this.informar('Tarea de verificación de dominios programada', { cada_ms: this.cadaMs });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.trabajador?.close();
    await this.cola.close();
    this.conexion.disconnect();
  }
}
