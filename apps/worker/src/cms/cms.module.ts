import { Logger, Module, type DynamicModule, type Provider } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { crearVerificarDominiosPendientes, VerificarDominiosPendientes } from '@vitrina/plataforma/cms';
import type { Clock, EventPublisher, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, EVENT_PUBLISHER, REPORTADOR_ERRORES, TENANT_CONTEXT, TypeOrmUnitOfWork, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';
import { TareaVerificacionDominios } from './tarea-verificacion-dominios.js';

export interface CmsWorkerOpciones {
  /** Para la lectura entre tenants, fuera de toda transacción. */
  dataSource: DataSource;
  redisUrl: string;
  /** Cada cuánto corre la tarea (CMS_VERIFICACION_CADA_MS). */
  cadaMs: number;
}

/** Spec 83. Necesita KernelInfraModule. ENTIDADES_CMS van en el DataSource y los esquemas de cms en el validador. */
@Module({})
export class CmsWorkerModule {
  static register({ dataSource, redisUrl, cadaMs }: CmsWorkerOpciones): DynamicModule {
    const logger = new Logger('Cms');
    const informar = (mensaje: string, datos: Record<string, unknown>) => logger.log({ mensaje, ...datos });
    const avisar = (mensaje: string, datos: Record<string, unknown>) => logger.warn({ mensaje, ...datos });
    const verificar: Provider = {
      provide: VerificarDominiosPendientes,
      useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, reloj: Clock, publicador: EventPublisher) =>
        crearVerificarDominiosPendientes({ dataSource, unidadDeTrabajo, contexto, reloj, publicador, avisar }),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, EVENT_PUBLISHER],
    };
    const tarea: Provider = {
      provide: TareaVerificacionDominios,
      useFactory: (verificarDominios: VerificarDominiosPendientes, reportador?: ReportadorErrores) =>
        new TareaVerificacionDominios(redisUrl, cadaMs, verificarDominios, informar, avisar, reportador),
      inject: [VerificarDominiosPendientes, { token: REPORTADOR_ERRORES, optional: true }],
    };
    return { module: CmsWorkerModule, providers: [verificar, tarea] };
  }
}
