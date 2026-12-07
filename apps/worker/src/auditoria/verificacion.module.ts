import { Logger, Module, type DynamicModule, type Provider } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { AlertarPlazosIncidentes, AuditoriaModule, VerificarTodosLosTenants } from '@vitrina/plataforma/auditoria';
import { REPORTADOR_ERRORES, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';
import { TareaPlazosIncidentes } from './tarea-plazos-incidentes.js';
import { TareaVerificacionIntegridad } from './tarea-verificacion.js';
import { TenantOperadorOrg } from './tenant-operador.org.js';

/** Spec 63: incidentes de seguridad de datos en el worker. */
export interface IncidentesOpciones {
  /** AUD_PLAZOS_INCIDENTES_CADA_MS. */
  plazosCadaMs: number;
  /** ORG_TENANT_OPERADOR. */
  tenantOperador: string;
}

export interface VerificacionOpciones {
  /** Para la lista de tenants con eventos, fuera de toda transacción. */
  dataSource: DataSource;
  redisUrl: string;
  /** AUD_VERIFICACION_CRON. */
  patron: string;
  /** Sin ellas no se registran el consumidor de aud.integridad.rota ni el control de plazos. */
  incidentes?: IncidentesOpciones;
}

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/**
 * Spec 20b y spec 63. Necesita KernelInfraModule con registrarEsquemasAud y AUDITORIA (registrarPuerto).
 * ENTIDADES_AUDITORIA y ENTIDADES_INCIDENTES van en el DataSource.
 */
@Module({})
export class VerificacionModule {
  static register({ dataSource, redisUrl, patron, incidentes }: VerificacionOpciones): DynamicModule {
    const logger = new Logger('Auditoria');
    const informar: Registrar = (mensaje, datos) => logger.log({ mensaje, ...datos });
    const avisar: Registrar = (mensaje, datos) => logger.warn({ mensaje, ...datos });
    const tarea: Provider = {
      provide: TareaVerificacionIntegridad,
      useFactory: (verificar: VerificarTodosLosTenants, reportador?: ReportadorErrores) =>
        new TareaVerificacionIntegridad(redisUrl, patron, verificar, informar, avisar, reportador),
      inject: [VerificarTodosLosTenants, { token: REPORTADOR_ERRORES, optional: true }],
    };
    const modulo: DynamicModule = { module: VerificacionModule, imports: [AuditoriaModule.registrarVerificacion(dataSource)], providers: [tarea] };
    if (!incidentes) return modulo;
    return {
      ...modulo,
      imports: [
        ...(modulo.imports ?? []),
        AuditoriaModule.registrarIncidentesWorker({ dataSource, tenantOperador: { useFactory: () => new TenantOperadorOrg(dataSource, incidentes.tenantOperador) } }),
      ],
      providers: [tarea, tareaPlazos(redisUrl, incidentes.plazosCadaMs, informar, avisar)],
    };
  }
}

function tareaPlazos(redisUrl: string, cadaMs: number, informar: Registrar, avisar: Registrar): Provider {
  return {
    provide: TareaPlazosIncidentes,
    useFactory: (alertar: AlertarPlazosIncidentes, reportador?: ReportadorErrores) => new TareaPlazosIncidentes(redisUrl, cadaMs, alertar, informar, avisar, reportador),
    inject: [AlertarPlazosIncidentes, { token: REPORTADOR_ERRORES, optional: true }],
  };
}
