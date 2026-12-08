import { Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { opcionesAntivirusDe, registrarEsquemasArc } from '@vitrina/plataforma/archivos';
import { AuditoriaModule, registrarEsquemasAud } from '@vitrina/plataforma/auditoria';
import { registrarEsquemasCat } from '@vitrina/plataforma/catalogos';
import { registrarEsquemasCms } from '@vitrina/plataforma/cms';
import { registrarEsquemasFe } from '@vitrina/plataforma/comprobantes';
import { EventosModule } from '@vitrina/plataforma/eventos';
import { registrarEsquemasIdn } from '@vitrina/plataforma/identidad';
import { registrarEsquemasNot } from '@vitrina/plataforma/notificaciones';
import { InMemoryEventSchemaValidator, KernelInfraModule } from '@vitrina/plataforma/kernel-infra';
import { ObservabilidadModule, salDocumento } from '@vitrina/plataforma/observabilidad';
import { registrarEsquemasOrg } from '@vitrina/plataforma/org';
import { registrarEsquemasSeg } from '@vitrina/plataforma/seguridad';
import { clavesMaestrasDe, SecretosModule } from '@vitrina/plataforma/secretos';
import { ArchivosWorkerModule } from './archivos/archivos.module.js';
import { CertificadosFeModule } from './certificados-fe/certificados-fe.module.js';
import { CmsWorkerModule } from './cms/cms.module.js';
import { VerificacionModule } from './auditoria/verificacion.module.js';
import type { Config } from './config/env.js';
import { CuotasModule } from './cuotas/cuotas.module.js';
import { ImportacionesModule } from './importaciones/importaciones.module.js';
import { NotificacionesWorkerModule } from './notificaciones/notificaciones.module.js';
import { EnviosFeModule } from './envios-fe/envios-fe.module.js';
import { PruebasFeModule } from './pruebas-fe/pruebas-fe.module.js';
import { SERVICIO } from './servicio.js';
import { SoporteModule } from './soporte/soporte.module.js';
import { VencimientosModule } from './vencimientos/vencimientos.module.js';

/** Cierra la base al final: después de que EventosModule esperó los trabajos en curso (beforeApplicationShutdown). */
class CierreBaseDeDatos implements OnApplicationShutdown {
  constructor(private readonly dataSource: DataSource) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.dataSource.isInitialized) await this.dataSource.destroy();
  }
}

@Module({})
export class WorkerModule {
  /** El DataSource llega ya inicializado desde main.ts. */
  static register(dataSource: DataSource, config: Config): DynamicModule {
    // La tarea de vencimientos publica eventos de org; cada componente que publique registra los suyos aquí.
    const validator = new InMemoryEventSchemaValidator();
    registrarEsquemasOrg(validator);
    registrarEsquemasSeg(validator);
    registrarEsquemasCat(validator);
    registrarEsquemasAud(validator);
    registrarEsquemasIdn(validator);
    registrarEsquemasArc(validator);
    registrarEsquemasNot(validator);
    registrarEsquemasFe(validator);
    registrarEsquemasCms(validator);
    // La misma referencia en WorkerModule y PruebasFeModule: una sola bóveda.
    const secretosModulo = SecretosModule.register({ claves: clavesMaestrasDe(config) });
    // La misma referencia en WorkerModule y EnviosFeModule: un solo Storage para el análisis y los CPE.
    const archivosModulo = ArchivosWorkerModule.register({
      dataSource,
      redisUrl: config.REDIS_URL,
      supabase: { url: config.SUPABASE_URL, secretKey: config.SUPABASE_SECRET_KEY },
      bucket: config.ARC_BUCKET,
      patronLimpieza: config.ARC_LIMPIEZA_CRON,
      antivirus: opcionesAntivirusDe(config),
      patronReencolado: config.ARC_REENCOLADO_CRON,
    });
    // La misma referencia en WorkerModule y EnviosFeModule: FE entrega el comprobante con NOTIFICACION_PORT (spec 59).
    const notificacionesModulo = NotificacionesWorkerModule.register({ redisUrl: config.REDIS_URL, entorno: config, dataSource, archivos: archivosModulo });
    return {
      module: WorkerModule,
      imports: [
        KernelInfraModule.register({ dataSource, validator }),
        ObservabilidadModule.register({ servicio: SERVICIO, nivel: config.LOG_LEVEL, salDocumento: salDocumento(config) }),
        EventosModule.registrarWorker({
          dataSource,
          redisUrl: config.REDIS_URL,
          relay: {
            intervaloMs: config.EVT_INTERVALO_MS,
            margenSeg: config.EVT_MARGEN_SEG,
            lote: config.EVT_LOTE,
            rebarridoSeg: config.EVT_REBARRIDO_SEG,
            ventanaSeg: config.EVT_VENTANA_SEG,
          },
          reintentos: { intentos: config.EVT_INTENTOS, esperaBaseMs: config.EVT_BACKOFF_MS, esperaMaximaMs: config.EVT_BACKOFF_MAX_MS },
          concurrencia: config.EVT_CONCURRENCIA,
        }),
        AuditoriaModule.registrarWorker(),
        // Spec 41: la bóveda audita sus escrituras; la lee la prueba del emisor electrónico (spec 50).
        AuditoriaModule.registrarPuerto(),
        secretosModulo,
        VencimientosModule.register({ dataSource, redisUrl: config.REDIS_URL, programar: true }),
        CuotasModule.register({ dataSource, redisUrl: config.REDIS_URL, programar: true }),
        SoporteModule.register({ dataSource, redisUrl: config.REDIS_URL, cadaMs: config.SOPORTE_VENCIMIENTO_CADA_MS, programar: true }),
        // Spec 83: verificación DNS periódica de los dominios propios de los sitios.
        CmsWorkerModule.register({ dataSource, redisUrl: config.REDIS_URL, cadaMs: config.CMS_VERIFICACION_CADA_MS }),
        ImportacionesModule.register({ redisUrl: config.REDIS_URL }),
        // Spec 63: consumidor de aud.integridad.rota (incidente BORRADOR) y control de plazos de 48 h cada 15 min.
        // Spec 64: constancia ARCO al titular por TR-NOT y alertas diarias al 50 % y 80 % del plazo.
        VerificacionModule.register({
          dataSource,
          redisUrl: config.REDIS_URL,
          patron: config.AUD_VERIFICACION_CRON,
          incidentes: { plazosCadaMs: config.AUD_PLAZOS_INCIDENTES_CADA_MS, tenantOperador: config.ORG_TENANT_OPERADOR },
          arco: { patron: config.AUD_PLAZOS_ARCO_CRON, notificaciones: notificacionesModulo },
        }),
        // Spec 49: aviso diario de certificados digitales por vencer.
        CertificadosFeModule.register({ dataSource, redisUrl: config.REDIS_URL, programar: true }),
        archivosModulo,
        // Spec 42: consumidor de not.mensaje.solicitado y cola not-envios hacia Resend.
        // Spec 45: consumidor de not.programacion.registrada, cola not-programaciones y su barrido.
        // Spec 59: la entrega lee los adjuntos de TR-ARC.
        notificacionesModulo,
        // Spec 50: consumidor de fe.prueba.solicitada y cola fe-pruebas hacia el PSE.
        PruebasFeModule.register({ redisUrl: config.REDIS_URL, entorno: config, secretos: secretosModulo }),
        // Spec 52: consumidor de cpe.emitido y cola fe-envios hacia SUNAT, con el XML y el CDR en TR-ARC.
        // Spec 59: consumidor de cpe.aceptado que entrega el comprobante al adquirente por TR-NOT.
        EnviosFeModule.register({
          redisUrl: config.REDIS_URL,
          entorno: config,
          dataSource,
          reintentosCadaMs: config.FE_REINTENTOS_CADA_MS,
          resumenCadaMs: config.FE_RESUMEN_CADA_MS,
          secretos: secretosModulo,
          archivos: archivosModulo,
          notificaciones: notificacionesModulo,
        }),
      ],
      providers: [{ provide: CierreBaseDeDatos, useValue: new CierreBaseDeDatos(dataSource) }],
    };
  }
}
