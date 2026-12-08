import { Logger, Module, type DynamicModule, type Provider } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { AlertarPlazosArco, AlertarPlazosIncidentes, AuditoriaModule, VerificarTodosLosTenants } from '@vitrina/plataforma/auditoria';
import { REPORTADOR_ERRORES, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';
import { NOTIFICACION_PORT, type NotificacionPort } from '@vitrina/plataforma/notificaciones';
import { CorreoTitularNotificaciones } from './correo-titular.notificaciones.js';
import { TareaPlazosArco } from './tarea-plazos-arco.js';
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

/** Spec 64: solicitudes ARCO en el worker. */
export interface ArcoOpciones {
  /** AUD_PLAZOS_ARCO_CRON, en America/Lima. */
  patron: string;
  /** El NotificacionesWorkerModule de WorkerModule (NOTIFICACION_PORT) para la constancia al titular. */
  notificaciones: DynamicModule;
}

export interface VerificacionOpciones {
  /** Para la lista de tenants con eventos, fuera de toda transacción. */
  dataSource: DataSource;
  redisUrl: string;
  /** AUD_VERIFICACION_CRON. */
  patron: string;
  /** Sin ellas no se registran el consumidor de aud.integridad.rota ni el control de plazos. */
  incidentes?: IncidentesOpciones;
  /** Sin ellas no se registran la constancia de arco.solicitado ni el control de plazos ARCO. */
  arco?: ArcoOpciones;
}

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

/**
 * Spec 20b, spec 63 y spec 64. Necesita KernelInfraModule con registrarEsquemasAud y AUDITORIA (registrarPuerto).
 * ENTIDADES_AUDITORIA, ENTIDADES_INCIDENTES y ENTIDADES_ARCO van en el DataSource.
 */
@Module({})
export class VerificacionModule {
  static register({ dataSource, redisUrl, patron, incidentes, arco }: VerificacionOpciones): DynamicModule {
    const logger = new Logger('Auditoria');
    const informar: Registrar = (mensaje, datos) => logger.log({ mensaje, ...datos });
    const avisar: Registrar = (mensaje, datos) => logger.warn({ mensaje, ...datos });
    const tarea: Provider = {
      provide: TareaVerificacionIntegridad,
      useFactory: (verificar: VerificarTodosLosTenants, reportador?: ReportadorErrores) =>
        new TareaVerificacionIntegridad(redisUrl, patron, verificar, informar, avisar, reportador),
      inject: [VerificarTodosLosTenants, { token: REPORTADOR_ERRORES, optional: true }],
    };
    const imports: NonNullable<DynamicModule['imports']> = [AuditoriaModule.registrarVerificacion(dataSource)];
    const providers: Provider[] = [tarea];
    if (incidentes) {
      imports.push(
        AuditoriaModule.registrarIncidentesWorker({ dataSource, tenantOperador: { useFactory: () => new TenantOperadorOrg(dataSource, incidentes.tenantOperador) } }),
      );
      providers.push(tareaPlazos(redisUrl, incidentes.plazosCadaMs, informar, avisar));
    }
    if (arco) {
      imports.push(
        AuditoriaModule.registrarArcoWorker({
          dataSource,
          imports: [arco.notificaciones],
          correoTitular: { useFactory: (notificaciones: NotificacionPort) => new CorreoTitularNotificaciones(notificaciones), inject: [NOTIFICACION_PORT] },
        }),
      );
      providers.push(tareaPlazosArco(redisUrl, arco.patron, informar, avisar));
    }
    return { module: VerificacionModule, imports, providers };
  }
}

function tareaPlazos(redisUrl: string, cadaMs: number, informar: Registrar, avisar: Registrar): Provider {
  return {
    provide: TareaPlazosIncidentes,
    useFactory: (alertar: AlertarPlazosIncidentes, reportador?: ReportadorErrores) => new TareaPlazosIncidentes(redisUrl, cadaMs, alertar, informar, avisar, reportador),
    inject: [AlertarPlazosIncidentes, { token: REPORTADOR_ERRORES, optional: true }],
  };
}

function tareaPlazosArco(redisUrl: string, patronArco: string, informar: Registrar, avisar: Registrar): Provider {
  return {
    provide: TareaPlazosArco,
    useFactory: (alertar: AlertarPlazosArco, reportador?: ReportadorErrores) => new TareaPlazosArco(redisUrl, patronArco, alertar, informar, avisar, reportador),
    inject: [AlertarPlazosArco, { token: REPORTADOR_ERRORES, optional: true }],
  };
}
