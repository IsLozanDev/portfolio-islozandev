import { Logger, type InjectionToken, type Provider } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Clock, EventPublisher, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import {
  CLOCK,
  EVENT_PUBLISHER,
  ID_GENERATOR,
  REPORTADOR_ERRORES,
  REPORTADOR_SIN_ENVIO,
  TENANT_CONTEXT,
  TypeOrmUnitOfWork,
  type ReportadorErrores,
} from '@vitrina/plataforma/kernel-infra';
import { AlertarPlazosIncidentes } from './application/incidentes/alertar-plazos-incidentes.js';
import { CerrarIncidente } from './application/incidentes/cerrar-incidente.js';
import { ConfirmarIncidente } from './application/incidentes/confirmar-incidente.js';
import { ConsultarIncidente } from './application/incidentes/consultar-incidente.js';
import { CrearBorradorPorIntegridad } from './application/incidentes/crear-borrador-por-integridad.js';
import type { DependenciasIncidentes, Registrar } from './application/incidentes/dependencias-incidentes.js';
import { DescartarIncidente } from './application/incidentes/descartar-incidente.js';
import { GenerarInformeAnpd } from './application/incidentes/generar-informe-anpd.js';
import { ListarIncidentes } from './application/incidentes/listar-incidentes.js';
import { RegistrarIncidente } from './application/incidentes/registrar-incidente.js';
import { RegistrarMedidas } from './application/incidentes/registrar-medidas.js';
import { RegistrarNotificacionAnpd } from './application/incidentes/registrar-notificacion-anpd.js';
import { AUDITORIA, type AuditoriaPort } from './application/ports/auditoria.port.js';
import { DATOS_TENANTS_AFECTADOS, type DatosTenantsAfectados } from './application/ports/datos-tenants-afectados.port.js';
import { TENANT_OPERADOR, type TenantOperador } from './application/ports/tenant-operador.port.js';
import { VERIFICADOR_OPERADOR_AUD, type VerificadorOperador } from './application/ports/verificador-operador.port.js';
import { ContadorIncidentesTypeOrm } from './infrastructure/typeorm/contador-incidentes.typeorm.js';
import { RepositorioIncidentesTypeOrm } from './infrastructure/typeorm/repositorio-incidentes.typeorm.js';
import { UmbralesPendientesSql } from './infrastructure/typeorm/umbrales-pendientes.sql.js';
import { EscritorInformeAnpdXlsx } from './infrastructure/xlsx/escritor-informe-anpd.xlsx.js';
import { IntegridadRotaConsumidor } from './interface/integridad-rota.consumidor.js';

const CONTEXTO_LOG = 'Auditoria';
const DEPENDENCIAS_INCIDENTES = Symbol('DEPENDENCIAS_INCIDENTES');

/** Fábrica de un proveedor que arma la app con sus propios tokens (mismo patrón que IdentidadModule). */
export interface FabricaDe<T> {
  useFactory: (...dependencias: never[]) => T;
  inject?: InjectionToken[];
}

/** Lo que la consola de incidentes necesita de org: lo arma apps/api (PL-10). */
export interface IncidentesApiOpciones {
  verificadorOperador: FabricaDe<VerificadorOperador>;
  datosTenantsAfectados: FabricaDe<DatosTenantsAfectados>;
}

export interface IncidentesWorkerOpciones {
  /** Para aud.incidentes_por_alertar, fuera de toda transacción. */
  dataSource: DataSource;
  tenantOperador: FabricaDe<TenantOperador>;
}

type CasoDeIncidente<T> = new (dependencias: DependenciasIncidentes) => T;

/** Los casos de uso de cambio reciben las mismas dependencias. */
const deIncidente = <T>(Clase: CasoDeIncidente<T>): Provider => ({
  provide: Clase,
  useFactory: (dependencias: DependenciasIncidentes) => new Clase(dependencias),
  inject: [DEPENDENCIAS_INCIDENTES],
});

/** Spec 63: rutas /v1/aud/incidentes. Usan AUDITORIA, global desde registrarApi. */
export function proveedoresIncidentesApi({ verificadorOperador, datosTenantsAfectados }: IncidentesApiOpciones): Provider[] {
  const logger = new Logger(CONTEXTO_LOG);
  return [
    { provide: VERIFICADOR_OPERADOR_AUD, ...verificadorOperador },
    { provide: DATOS_TENANTS_AFECTADOS, ...datosTenantsAfectados },
    {
      provide: DEPENDENCIAS_INCIDENTES,
      useFactory: (
        unidadDeTrabajo: TypeOrmUnitOfWork,
        contexto: TenantContext,
        reloj: Clock,
        ids: IdGenerator,
        eventos: EventPublisher,
        auditoria: AuditoriaPort,
        verificador: VerificadorOperador,
      ): DependenciasIncidentes => ({
        unidadDeTrabajo,
        contexto,
        reloj,
        ids,
        eventos,
        auditoria,
        verificador,
        repositorio: new RepositorioIncidentesTypeOrm(unidadDeTrabajo, contexto),
      }),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA, VERIFICADOR_OPERADOR_AUD],
    },
    deIncidente(ListarIncidentes),
    {
      provide: ConsultarIncidente,
      useFactory: (dependencias: DependenciasIncidentes, tenantsAfectados: DatosTenantsAfectados) => new ConsultarIncidente({ ...dependencias, tenantsAfectados }),
      inject: [DEPENDENCIAS_INCIDENTES, DATOS_TENANTS_AFECTADOS],
    },
    deIncidente(ConfirmarIncidente),
    deIncidente(DescartarIncidente),
    deIncidente(RegistrarMedidas),
    deIncidente(RegistrarNotificacionAnpd),
    deIncidente(CerrarIncidente),
    {
      provide: RegistrarIncidente,
      useFactory: (dependencias: DependenciasIncidentes, unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, tenantsAfectados: DatosTenantsAfectados) =>
        new RegistrarIncidente({ ...dependencias, contador: new ContadorIncidentesTypeOrm(unidadDeTrabajo, contexto), tenantsAfectados }),
      inject: [DEPENDENCIAS_INCIDENTES, TypeOrmUnitOfWork, TENANT_CONTEXT, DATOS_TENANTS_AFECTADOS],
    },
    {
      provide: GenerarInformeAnpd,
      useFactory: (dependencias: DependenciasIncidentes, tenantsAfectados: DatosTenantsAfectados) =>
        new GenerarInformeAnpd({
          ...dependencias,
          tenantsAfectados,
          escritor: new EscritorInformeAnpdXlsx(),
          avisar: (mensaje, datos) => logger.error({ evento: mensaje, ...datos }),
        }),
      inject: [DEPENDENCIAS_INCIDENTES, DATOS_TENANTS_AFECTADOS],
    },
  ];
}

/** Spec 63: consumidor de aud.integridad.rota y control de plazos. Usan AUDITORIA, global desde registrarPuerto. */
export function proveedoresIncidentesWorker({ dataSource, tenantOperador }: IncidentesWorkerOpciones): Provider[] {
  const logger = new Logger(CONTEXTO_LOG);
  return [
    { provide: TENANT_OPERADOR, ...tenantOperador },
    {
      provide: IntegridadRotaConsumidor,
      useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, reloj: Clock, ids: IdGenerator, auditoria: AuditoriaPort, operador: TenantOperador) =>
        new IntegridadRotaConsumidor(
          new CrearBorradorPorIntegridad({
            reloj,
            ids,
            auditoria,
            repositorio: new RepositorioIncidentesTypeOrm(unidadDeTrabajo, contexto),
            contador: new ContadorIncidentesTypeOrm(unidadDeTrabajo, contexto),
            tenantOperador: operador,
            enTenant: (tenantId, trabajo) => unidadDeTrabajo.runEnTenant(tenantId, trabajo),
          }),
        ),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, AUDITORIA, TENANT_OPERADOR],
    },
    {
      provide: AlertarPlazosIncidentes,
      useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, reloj: Clock, eventos: EventPublisher, reportador: ReportadorErrores = REPORTADOR_SIN_ENVIO) =>
        new AlertarPlazosIncidentes({
          unidadDeTrabajo,
          contexto,
          reloj,
          eventos,
          repositorio: new RepositorioIncidentesTypeOrm(unidadDeTrabajo, contexto),
          umbrales: new UmbralesPendientesSql(dataSource),
          informar: (mensaje, datos) => logger.log({ evento: mensaje, ...datos }),
          avisar: (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }),
          alertar: alertaCritica(logger, reportador),
        }),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, EVENT_PUBLISHER, { token: REPORTADOR_ERRORES, optional: true }],
    },
  ];
}

function alertaCritica(logger: Logger, reportador: ReportadorErrores): Registrar {
  return (mensaje, datos) => {
    logger.error({ evento: mensaje, ...datos });
    reportador.reportar(new Error(mensaje), Object.fromEntries(Object.entries(datos).map(([clave, valor]) => [clave, String(valor)])));
  };
}
