import { Logger, Module, type DynamicModule } from '@nestjs/common';
import { CatalogosModule } from '@vitrina/plataforma/catalogos';
import {
  BarrerReintentosEnvio,
  BarrerResumenes,
  ComprobantesModule,
  ConsultarTicket,
  EnviarComprobante,
  EnviarDocumentoAsincrono,
  RecuperarCdrFaltante,
  type EntornoFe,
} from '@vitrina/plataforma/comprobantes';
import { REPORTADOR_ERRORES, type ReportadorErrores } from '@vitrina/plataforma/kernel-infra';
import { OrgModule } from '@vitrina/plataforma/org';
import { ParametrosModule } from '@vitrina/plataforma/parametros';
import type { DataSource } from 'typeorm';
import { TareaEnviosFe } from './tarea-envios-fe.js';
import { TareaReintentosFe } from './tarea-reintentos-fe.js';
import { TareaResumenesFe } from './tarea-resumenes-fe.js';

const CONTEXTO_LOG = 'EnviosFe';

export interface EnviosFeOpciones {
  /** Cola `fe-envios` y caché de catálogos. */
  redisUrl: string;
  entorno: EntornoFe;
  /** Lectura del calendario de reintentos entre tenants (spec 56). */
  dataSource: DataSource;
  /** FE_REINTENTOS_CADA_MS: cada cuánto se barre el calendario (spec 56). */
  reintentosCadaMs: number;
  /** FE_RESUMEN_CADA_MS: cada cuánto se barren el resumen diario y las bajas (spec 55). */
  resumenCadaMs: number;
  /** El SecretosModule (BOVEDA_SECRETOS) que importa WorkerModule: la misma referencia, una sola bóveda. */
  secretos: DynamicModule;
  /** El ArchivosWorkerModule que importa WorkerModule (ARCHIVO_SISTEMA_PORT): la misma referencia, un solo Storage. */
  archivos: DynamicModule;
  /** El NotificacionesWorkerModule que importa WorkerModule (NOTIFICACION_PORT, spec 59): las mismas colas. */
  notificaciones: DynamicModule;
}

/**
 * Spec 52: consumidor de `cpe.emitido` y cola `fe-envios` hacia SUNAT, con el XML y el CDR en TR-ARC. Spec 59:
 * consumidor de `cpe.aceptado` que entrega el comprobante al adquirente por TR-NOT. Spec 56: barrido del calendario
 * de reintentos y alerta a 24 h del plazo. Spec 56b: circuito de envío en Redis y búsqueda horaria del CDR que faltó.
 * Spec 55: cola `fe-resumenes` con el resumen diario de boletas, las comunicaciones de baja y su ticket. Necesita
 * KernelInfraModule con registrarEsquemasFe; ENTIDADES_FE, ENTIDADES_ORG, ENTIDADES_CAT, ENTIDADES_SEC y ENTIDADES_ARC
 * van en el DataSource.
 */
@Module({})
export class EnviosFeModule {
  static register({ redisUrl, entorno, dataSource, reintentosCadaMs, resumenCadaMs, secretos, archivos, notificaciones }: EnviosFeOpciones): DynamicModule {
    const logger = new Logger(CONTEXTO_LOG);
    const informar = (mensaje: string, datos: Record<string, unknown>) => logger.log({ mensaje, ...datos });
    const avisar = (mensaje: string, datos: Record<string, unknown>) => logger.warn({ mensaje, ...datos });
    return {
      module: EnviosFeModule,
      imports: [
        ComprobantesModule.registerEnvios({
          redisUrl,
          entorno,
          dataSource,
          imports: [
            OrgModule.register(),
            CatalogosModule.registrarLectura({ redisUrl }),
            ParametrosModule.registrarLectura({ redisUrl }),
            secretos,
            archivos,
            notificaciones,
          ],
        }),
      ],
      providers: [
        {
          provide: TareaEnviosFe,
          useFactory: (enviar: EnviarComprobante, reportador?: ReportadorErrores) => new TareaEnviosFe(redisUrl, enviar, informar, avisar, reportador),
          inject: [EnviarComprobante, { token: REPORTADOR_ERRORES, optional: true }],
        },
        {
          provide: TareaReintentosFe,
          useFactory: (barrer: BarrerReintentosEnvio, recuperarCdr: RecuperarCdrFaltante, reportador?: ReportadorErrores) =>
            new TareaReintentosFe(redisUrl, reintentosCadaMs, barrer, recuperarCdr, informar, avisar, reportador),
          inject: [BarrerReintentosEnvio, RecuperarCdrFaltante, { token: REPORTADOR_ERRORES, optional: true }],
        },
        {
          provide: TareaResumenesFe,
          useFactory: (barrer: BarrerResumenes, enviar: EnviarDocumentoAsincrono, consultar: ConsultarTicket, reportador?: ReportadorErrores) =>
            new TareaResumenesFe(redisUrl, resumenCadaMs, barrer, enviar, consultar, informar, avisar, reportador),
          inject: [BarrerResumenes, EnviarDocumentoAsincrono, ConsultarTicket, { token: REPORTADOR_ERRORES, optional: true }],
        },
      ],
    };
  }
}
