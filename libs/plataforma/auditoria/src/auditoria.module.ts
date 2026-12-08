import { Logger, Module, type DynamicModule } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Clock, EventPublisher, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, EVENT_PUBLISHER, ID_GENERATOR, TENANT_CONTEXT, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { ALCANCE_ACTOR, DIRECTORIO_SEG, type AlcanceActor, type DirectorioSeg } from '@vitrina/plataforma/seguridad';
import { AuditarEventoDePlataforma } from './application/auditar-evento-de-plataforma.js';
import { ConsultarAuditoria, type DependenciasConsultaAuditoria } from './application/consultar-auditoria.js';
import { ExportarAuditoria } from './application/exportar-auditoria.js';
import { FABRICA_ESCRITOR_AUDITORIA, type FabricaEscritorAuditoria } from './application/ports/escritor-auditoria.port.js';
import type { DependenciasRegistro } from './application/dependencias-registro.js';
import { AUDITORIA, type AuditoriaPort } from './application/ports/auditoria.port.js';
import { ObtenerEventoAuditoria } from './application/obtener-evento-auditoria.js';
import { ObtenerUltimaVerificacion } from './application/obtener-ultima-verificacion.js';
import { VerificarIntegridad } from './application/verificar-integridad.js';
import { VerificarTodosLosTenants } from './application/verificar-todos-los-tenants.js';
import { RegistrarAccesoSensible } from './application/registrar-acceso-sensible.js';
import { RegistrarEvento } from './application/registrar-evento.js';
import { LecturaAuditoriaTypeOrm } from './infrastructure/typeorm/lectura-auditoria.typeorm.js';
import { RegistroAuditoriaTypeOrm } from './infrastructure/typeorm/registro-auditoria.typeorm.js';
import { RegistroVerificacionesTypeOrm, TenantsConEventosTypeOrm } from './infrastructure/typeorm/registro-verificaciones.typeorm.js';
import { EscritorAuditoriaXlsx } from './infrastructure/xlsx/escritor-auditoria.xlsx.js';
import { AuditoriaController } from './interface/auditoria.controller.js';
import { AuditoriaConsumidor } from './interface/auditoria.consumidor.js';
import { AlertarPlazosIncidentes } from './application/incidentes/alertar-plazos-incidentes.js';
import { IncidentesController } from './interface/incidentes.controller.js';
import { AlertarPlazosArco } from './application/arco/alertar-plazos-arco.js';
import { proveedoresArcoApi, proveedoresArcoWorker, type ArcoApiOpciones, type ArcoWorkerOpciones } from './arco.proveedores.js';
import { ArcoController } from './interface/arco.controller.js';
import {
  proveedoresIncidentesApi,
  proveedoresIncidentesWorker,
  type IncidentesApiOpciones,
  type IncidentesWorkerOpciones,
} from './incidentes.proveedores.js';

const CONTEXTO_LOG = 'Auditoria';
const DEPENDENCIAS_CONSULTA = Symbol('DEPENDENCIAS_CONSULTA_AUDITORIA');
type CasoDeConsulta<T> = new (dependencias: DependenciasConsultaAuditoria) => T;

/** Los casos de uso de lectura reciben las mismas dependencias. */
const deConsulta = <T>(Clase: CasoDeConsulta<T>) => ({
  provide: Clase,
  useFactory: (dependencias: DependenciasConsultaAuditoria) => new Clase(dependencias),
  inject: [DEPENDENCIAS_CONSULTA],
});

const PROVEEDOR_AUDITORIA = {
  provide: AUDITORIA,
  useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, ids: IdGenerator, reloj: Clock) =>
    crearAuditoria({ contexto, ids, reloj, registro: crearRegistro(unidadDeTrabajo) }),
  inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, ID_GENERATOR, CLOCK],
};

// Usa los tokens de KernelInfraModule (global), que la app debe importar.
@Module({})
export class AuditoriaModule {
  /**
   * `AUDITORIA` para los casos de uso de apps/api y las rutas /v1/aud (spec 20b). Global: los módulos de
   * producto lo inyectan sin importarlo. Usa ALCANCE_ACTOR y DIRECTORIO_SEG de SeguridadModule (global).
   */
  static registrarApi(): DynamicModule {
    return {
      module: AuditoriaModule,
      global: true,
      controllers: [AuditoriaController],
      providers: [
        {
          provide: DEPENDENCIAS_CONSULTA,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            alcanceActor: AlcanceActor,
            directorio: DirectorioSeg,
          ): DependenciasConsultaAuditoria => ({
            unidadDeTrabajo,
            contexto,
            reloj,
            alcanceActor,
            directorio,
            lectura: new LecturaAuditoriaTypeOrm(unidadDeTrabajo, contexto),
          }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ALCANCE_ACTOR, DIRECTORIO_SEG],
        },
        deConsulta(ConsultarAuditoria),
        deConsulta(ObtenerEventoAuditoria),
        {
          provide: ExportarAuditoria,
          useFactory: (dependencias: DependenciasConsultaAuditoria, auditoria: AuditoriaPort) => {
            const logger = new Logger(CONTEXTO_LOG);
            return new ExportarAuditoria({ ...dependencias, auditoria, avisar: (mensaje, datos) => logger.error({ evento: mensaje, ...datos }) });
          },
          inject: [DEPENDENCIAS_CONSULTA, AUDITORIA],
        },
        { provide: FABRICA_ESCRITOR_AUDITORIA, useValue: ((destino) => new EscritorAuditoriaXlsx(destino)) satisfies FabricaEscritorAuditoria },
        {
          provide: ObtenerUltimaVerificacion,
          useFactory: (dependencias: DependenciasConsultaAuditoria, unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext) =>
            new ObtenerUltimaVerificacion({ ...dependencias, registro: new RegistroVerificacionesTypeOrm(unidadDeTrabajo, contexto) }),
          inject: [DEPENDENCIAS_CONSULTA, TypeOrmUnitOfWork, TENANT_CONTEXT],
        },
        PROVEEDOR_AUDITORIA,
      ],
      exports: [AUDITORIA],
    };
  }

  /**
   * Verificación de la cadena de hash (spec 20b) para apps/worker y su CLI. `dataSource` lee la lista de
   * tenants con eventos fuera de toda transacción de tenant. El validador de eventos necesita registrarEsquemasAud.
   */
  static registrarVerificacion(dataSource: DataSource): DynamicModule {
    const logger = new Logger(CONTEXTO_LOG);
    return {
      module: AuditoriaModule,
      providers: [
        {
          provide: VerificarIntegridad,
          useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, ids: IdGenerator, reloj: Clock, eventos: EventPublisher) =>
            new VerificarIntegridad({
              unidadDeTrabajo,
              contexto,
              ids,
              reloj,
              eventos,
              registro: new RegistroVerificacionesTypeOrm(unidadDeTrabajo, contexto),
              avisarRotura: (datos) => logger.error(datos),
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, ID_GENERATOR, CLOCK, EVENT_PUBLISHER],
        },
        {
          provide: VerificarTodosLosTenants,
          useFactory: (verificar: VerificarIntegridad, reloj: Clock) =>
            new VerificarTodosLosTenants({
              tenants: new TenantsConEventosTypeOrm(dataSource),
              verificar,
              reloj,
              informar: (mensaje, datos) => logger.log({ evento: mensaje, ...datos }),
              avisar: (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }),
            }),
          inject: [VerificarIntegridad, CLOCK],
        },
      ],
      exports: [VerificarIntegridad, VerificarTodosLosTenants],
    };
  }

  /**
   * Solo `AUDITORIA`, global, para las apps sin SeguridadModule ni rutas /v1/aud (apps/worker y sus CLI): la bóveda
   * de secretos audita sus escrituras con él (spec 41).
   */
  static registrarPuerto(): DynamicModule {
    return { module: AuditoriaModule, global: true, providers: [PROVEEDOR_AUDITORIA], exports: [AUDITORIA] };
  }

  /**
   * Consola de incidentes de seguridad de datos (spec 63): /v1/aud/incidentes. Usa AUDITORIA de registrarApi y
   * ResolverPermisos de SeguridadModule; el verificador de operador y los datos de los tenants los arma apps/api con org.
   */
  static registrarIncidentesApi(opciones: IncidentesApiOpciones): DynamicModule {
    return { module: AuditoriaModule, controllers: [IncidentesController], providers: proveedoresIncidentesApi(opciones) };
  }

  /**
   * Incidentes en apps/worker (spec 63): consumidor de `aud.integridad.rota` (BORRADOR en el tenant operador) y
   * `AlertarPlazosIncidentes` para la tarea de plazos. Usa AUDITORIA de registrarPuerto.
   */
  static registrarIncidentesWorker(opciones: IncidentesWorkerOpciones): DynamicModule {
    return { module: AuditoriaModule, providers: proveedoresIncidentesWorker(opciones), exports: [AlertarPlazosIncidentes] };
  }

  /**
   * Solicitudes ARCO del tenant (spec 64): /v1/aud/arco. Usa AUDITORIA de registrarApi; los adaptadores sobre ARC, PER,
   * CFG y CAT los arma apps/api.
   */
  static registrarArcoApi(opciones: ArcoApiOpciones): DynamicModule {
    return { module: AuditoriaModule, imports: opciones.imports, controllers: [ArcoController], providers: proveedoresArcoApi(opciones) };
  }

  /**
   * ARCO en apps/worker (spec 64): constancia al titular por `arco.solicitado` y `AlertarPlazosArco` para la tarea
   * diaria de plazos. Usa AUDITORIA de registrarPuerto.
   */
  static registrarArcoWorker(opciones: ArcoWorkerOpciones): DynamicModule {
    return { module: AuditoriaModule, imports: opciones.imports, providers: proveedoresArcoWorker(opciones), exports: [AlertarPlazosArco] };
  }

  /** Consumidor `auditoria` de los eventos de plataforma. EventosModule.registrarWorker lo descubre por `@SuscribirEvento`. */
  static registrarWorker(): DynamicModule {
    return {
      module: AuditoriaModule,
      providers: [
        {
          provide: AuditoriaConsumidor,
          useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, ids: IdGenerator) =>
            new AuditoriaConsumidor(new AuditarEventoDePlataforma({ ids, registro: crearRegistro(unidadDeTrabajo) })),
          inject: [TypeOrmUnitOfWork, ID_GENERATOR],
        },
      ],
    };
  }
}

function crearRegistro(unidadDeTrabajo: TypeOrmUnitOfWork): RegistroAuditoriaTypeOrm {
  const logger = new Logger(CONTEXTO_LOG);
  return new RegistroAuditoriaTypeOrm(unidadDeTrabajo, (mensaje, datos) => logger.error({ mensaje, ...datos }));
}

function crearAuditoria(dependencias: DependenciasRegistro): AuditoriaPort {
  const registrarEvento = new RegistrarEvento(dependencias);
  const registrarAccesoSensible = new RegistrarAccesoSensible(dependencias);
  return {
    registrar: (entrada) => registrarEvento.ejecutar(entrada),
    registrarAccesoSensible: (entrada) => registrarAccesoSensible.ejecutar(entrada),
  };
}
