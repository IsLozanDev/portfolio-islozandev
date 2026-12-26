import { Logger, type ModuleMetadata, type Provider } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Clock, EventPublisher, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, EVENT_PUBLISHER, ID_GENERATOR, TENANT_CONTEXT, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { AlertarPlazosArco } from './application/arco/alertar-plazos-arco.js';
import { AportanteAccesosSensibles } from './application/arco/aportante-accesos-sensibles.js';
import type { DependenciasAtencionConCorreo } from './application/arco/atender-solicitud-arco.js';
import { ConsultarCumplimientoArco } from './application/arco/consultar-cumplimiento-arco.js';
import { ConsultarSolicitudArco } from './application/arco/consultar-solicitud-arco.js';
import { DecidirSolicitudArco } from './application/arco/decidir-solicitud-arco.js';
import { EjecutarCancelacionArco } from './application/arco/ejecutar-cancelacion-arco.js';
import type { DependenciasArco } from './application/arco/dependencias-arco.js';
import { EnviarConstanciaArco } from './application/arco/enviar-constancia-arco.js';
import { IniciarAtencionArco } from './application/arco/iniciar-atencion-arco.js';
import { ListarSolicitudesArco, type DependenciasConsultaArco } from './application/arco/listar-solicitudes-arco.js';
import { MarcarEjecucionArco } from './application/arco/marcar-ejecucion-arco.js';
import { ProrrogarSolicitudArco } from './application/arco/prorrogar-solicitud-arco.js';
import { RecolectarAportesArco } from './application/arco/recolectar-aportes-arco.js';
import { RegistrarSolicitudArco } from './application/arco/registrar-solicitud-arco.js';
import { ResponderSolicitudArco } from './application/arco/responder-solicitud-arco.js';
import type { Registrar } from './application/incidentes/dependencias-incidentes.js';
import { ALMACEN_COMPILADO_ARCO, type AlmacenCompiladoArco } from './application/ports/almacen-compilado-arco.port.js';
import { APORTANTES_ARCO, type AportanteArco, type RepositorioAportesArco } from './application/ports/aportes-arco.port.js';
import { AUDITORIA, type AuditoriaPort } from './application/ports/auditoria.port.js';
import { EJECUTORES_CANCELACION, type EjecutorCancelacion, type RepositorioCancelacionArco } from './application/ports/cancelacion-arco.port.js';
import { CORREO_TITULAR_ARCO, type CorreoTitularArco } from './application/ports/correo-titular-arco.port.js';
import {
  CALENDARIO_ARCO,
  DOCUMENTO_IDENTIDAD_ARCO,
  PLAZOS_ARCO,
  TITULAR_PERSONA,
  type CalendarioArco,
  type DocumentoIdentidadArco,
  type PlazosArco,
  type TitularPersona,
} from './application/ports/dependencias-externas-arco.port.js';
import type { FabricaDe } from './incidentes.proveedores.js';
import { ArcoPorAlertarSql } from './infrastructure/typeorm/arco-por-alertar.sql.js';
import { ContadorArcoTypeOrm } from './infrastructure/typeorm/contador-arco.typeorm.js';
import { LecturaAuditoriaTypeOrm } from './infrastructure/typeorm/lectura-auditoria.typeorm.js';
import { PuntoDeRetornoTypeOrm } from './infrastructure/typeorm/punto-de-retorno.typeorm.js';
import { RepositorioAportesArcoTypeOrm } from './infrastructure/typeorm/repositorio-aportes-arco.typeorm.js';
import { RepositorioCancelacionArcoTypeOrm } from './infrastructure/typeorm/repositorio-cancelacion-arco.typeorm.js';
import { RepositorioSolicitudesArcoTypeOrm } from './infrastructure/typeorm/repositorio-solicitudes-arco.typeorm.js';
import { ArcoSolicitadoConsumidor } from './interface/arco-solicitado.consumidor.js';

const CONTEXTO_LOG = 'Auditoria';
const DEPENDENCIAS_ARCO = Symbol('DEPENDENCIAS_ARCO');
const DEPENDENCIAS_CONSULTA_ARCO = Symbol('DEPENDENCIAS_CONSULTA_ARCO');
const DEPENDENCIAS_ATENCION_ARCO = Symbol('DEPENDENCIAS_ATENCION_ARCO');
const REPOSITORIO_APORTES_ARCO = Symbol('REPOSITORIO_APORTES_ARCO');
const APORTANTES_EXTERNOS_ARCO = Symbol('APORTANTES_EXTERNOS_ARCO');
const REPOSITORIO_CANCELACION_ARCO = Symbol('REPOSITORIO_CANCELACION_ARCO');

/** Lo que las solicitudes ARCO necesitan de arc, per, cfg, cat y not: lo arma apps/api (PL-10). */
export interface ArcoApiOpciones {
  /** Los módulos que dan ARCHIVO_PORT, ARCHIVO_SISTEMA_PORT, PERSONA_PORT, PARAMETRO_PORT, CALENDARIO_PORT y NOTIFICACION_PORT a las fábricas. */
  imports: ModuleMetadata['imports'];
  documentoIdentidad: FabricaDe<DocumentoIdentidadArco>;
  titularPersona: FabricaDe<TitularPersona>;
  plazos: FabricaDe<PlazosArco>;
  calendario: FabricaDe<CalendarioArco>;
  /** Spec 65: los aportantes de fuera de aud (hoy `PER`). El de `AUD` lo suma esta lib. */
  aportantes: FabricaDe<AportanteArco[]>;
  /** Spec 65: el compilado de un ACCESO sobre ARCHIVO_SISTEMA_PORT. */
  almacenCompilado: FabricaDe<AlmacenCompiladoArco>;
  /** Spec 65: respuesta, improcedencia y prórroga al titular sobre NOTIFICACION_PORT. */
  correoTitular: FabricaDe<CorreoTitularArco>;
  /** Spec 68: los ejecutores de la cancelación (`PER`, `NOT`, `FE`) sobre PERSONA_PORT, ANONIMIZACION_MENSAJES_PORT y CONTEO_COMPROBANTES_PORT. */
  ejecutoresCancelacion: FabricaDe<EjecutorCancelacion[]>;
}

export interface ArcoWorkerOpciones {
  /** El módulo que da NOTIFICACION_PORT a la fábrica de `correoTitular`. */
  imports: ModuleMetadata['imports'];
  /** Para aud.arco_por_alertar, fuera de toda transacción. */
  dataSource: DataSource;
  /** La constancia al titular sobre NOTIFICACION_PORT: lo arma apps/worker. */
  correoTitular: FabricaDe<CorreoTitularArco>;
}

const PROVEEDOR_DEPENDENCIAS_ARCO: Provider = {
  provide: DEPENDENCIAS_ARCO,
  useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, reloj: Clock, eventos: EventPublisher, auditoria: AuditoriaPort): DependenciasArco => ({
    unidadDeTrabajo,
    contexto,
    reloj,
    eventos,
    auditoria,
    repositorio: new RepositorioSolicitudesArcoTypeOrm(unidadDeTrabajo, contexto),
  }),
  inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, EVENT_PUBLISHER, AUDITORIA],
};

/** Un caso de uso que recibe solo las dependencias de `token`. */
const casoDeUso = <Dependencias, Caso>(Clase: new (dependencias: Dependencias) => Caso, token: symbol): Provider => ({
  provide: Clase,
  useFactory: (dependencias: Dependencias) => new Clase(dependencias),
  inject: [token],
});

/** Specs 64 y 65: rutas /v1/aud/arco. Usan AUDITORIA, global desde registrarApi. */
export function proveedoresArcoApi(opciones: ArcoApiOpciones): Provider[] {
  const { documentoIdentidad, titularPersona, plazos, calendario } = opciones;
  return [
    { provide: DOCUMENTO_IDENTIDAD_ARCO, ...documentoIdentidad },
    { provide: TITULAR_PERSONA, ...titularPersona },
    { provide: PLAZOS_ARCO, ...plazos },
    { provide: CALENDARIO_ARCO, ...calendario },
    PROVEEDOR_DEPENDENCIAS_ARCO,
    {
      provide: DEPENDENCIAS_CONSULTA_ARCO,
      useFactory: (dependencias: DependenciasArco, calendarioArco: CalendarioArco): DependenciasConsultaArco => ({ ...dependencias, calendario: calendarioArco }),
      inject: [DEPENDENCIAS_ARCO, CALENDARIO_ARCO],
    },
    casoDeUso(ListarSolicitudesArco, DEPENDENCIAS_CONSULTA_ARCO),
    {
      provide: RegistrarSolicitudArco,
      useFactory: (
        dependencias: DependenciasArco,
        unidadDeTrabajo: TypeOrmUnitOfWork,
        contexto: TenantContext,
        documentos: DocumentoIdentidadArco,
        titulares: TitularPersona,
        plazosArco: PlazosArco,
        calendarioArco: CalendarioArco,
      ) =>
        new RegistrarSolicitudArco({
          ...dependencias,
          contador: new ContadorArcoTypeOrm(unidadDeTrabajo, contexto),
          documentos,
          titulares,
          plazos: plazosArco,
          calendario: calendarioArco,
        }),
      inject: [DEPENDENCIAS_ARCO, TypeOrmUnitOfWork, TENANT_CONTEXT, DOCUMENTO_IDENTIDAD_ARCO, TITULAR_PERSONA, PLAZOS_ARCO, CALENDARIO_ARCO],
    },
    ...proveedoresAtencionArco(opciones),
  ];
}

/** Spec 65: aportes, decisión, ejecución, prórroga, respuesta con compilado y cumplimiento mensual. Spec 68: cancelación. */
function proveedoresAtencionArco({ aportantes, almacenCompilado, correoTitular, ejecutoresCancelacion }: ArcoApiOpciones): Provider[] {
  const logger = new Logger(CONTEXTO_LOG);
  const avisar: Registrar = (mensaje, datos) => logger.warn({ evento: mensaje, ...datos });
  return [
    { provide: APORTANTES_EXTERNOS_ARCO, ...aportantes },
    {
      provide: APORTANTES_ARCO,
      useFactory: (externos: AportanteArco[], unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, reloj: Clock): AportanteArco[] => [
        ...externos,
        new AportanteAccesosSensibles(new LecturaAuditoriaTypeOrm(unidadDeTrabajo, contexto), reloj),
      ],
      inject: [APORTANTES_EXTERNOS_ARCO, TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK],
    },
    { provide: ALMACEN_COMPILADO_ARCO, ...almacenCompilado },
    { provide: CORREO_TITULAR_ARCO, ...correoTitular },
    {
      provide: REPOSITORIO_APORTES_ARCO,
      useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext): RepositorioAportesArco => new RepositorioAportesArcoTypeOrm(unidadDeTrabajo, contexto),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
    },
    { provide: EJECUTORES_CANCELACION, ...ejecutoresCancelacion },
    {
      provide: REPOSITORIO_CANCELACION_ARCO,
      useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext): RepositorioCancelacionArco =>
        new RepositorioCancelacionArcoTypeOrm(unidadDeTrabajo, contexto),
      inject: [TypeOrmUnitOfWork, TENANT_CONTEXT],
    },
    {
      provide: DEPENDENCIAS_ATENCION_ARCO,
      useFactory: (dependencias: DependenciasArco, correo: CorreoTitularArco, ids: IdGenerator): DependenciasAtencionConCorreo => ({ ...dependencias, correo, ids }),
      inject: [DEPENDENCIAS_ARCO, CORREO_TITULAR_ARCO, ID_GENERATOR],
    },
    {
      provide: ConsultarSolicitudArco,
      useFactory: (dependencias: DependenciasConsultaArco, aportes: RepositorioAportesArco, cancelaciones: RepositorioCancelacionArco) =>
        new ConsultarSolicitudArco({ ...dependencias, aportes, cancelaciones }),
      inject: [DEPENDENCIAS_CONSULTA_ARCO, REPOSITORIO_APORTES_ARCO, REPOSITORIO_CANCELACION_ARCO],
    },
    casoDeUso(ConsultarCumplimientoArco, DEPENDENCIAS_ARCO),
    {
      provide: IniciarAtencionArco,
      useFactory: (dependencias: DependenciasArco, unidadDeTrabajo: TypeOrmUnitOfWork, aportantesArco: AportanteArco[], aportes: RepositorioAportesArco) =>
        new IniciarAtencionArco({
          ...dependencias,
          recolector: new RecolectarAportesArco({ aportantes: aportantesArco, aportes, puntoDeRetorno: new PuntoDeRetornoTypeOrm(unidadDeTrabajo), avisar }),
        }),
      inject: [DEPENDENCIAS_ARCO, TypeOrmUnitOfWork, APORTANTES_ARCO, REPOSITORIO_APORTES_ARCO],
    },
    casoDeUso(DecidirSolicitudArco, DEPENDENCIAS_ATENCION_ARCO),
    casoDeUso(MarcarEjecucionArco, DEPENDENCIAS_ARCO),
    {
      provide: EjecutarCancelacionArco,
      useFactory: (
        dependencias: DependenciasArco,
        unidadDeTrabajo: TypeOrmUnitOfWork,
        ejecutores: EjecutorCancelacion[],
        cancelaciones: RepositorioCancelacionArco,
      ) => new EjecutarCancelacionArco({ ...dependencias, ejecutores, cancelaciones, puntoDeRetorno: new PuntoDeRetornoTypeOrm(unidadDeTrabajo), avisar }),
      inject: [DEPENDENCIAS_ARCO, TypeOrmUnitOfWork, EJECUTORES_CANCELACION, REPOSITORIO_CANCELACION_ARCO],
    },
    {
      provide: ProrrogarSolicitudArco,
      useFactory: (dependencias: DependenciasAtencionConCorreo, calendario: CalendarioArco) => new ProrrogarSolicitudArco({ ...dependencias, calendario }),
      inject: [DEPENDENCIAS_ATENCION_ARCO, CALENDARIO_ARCO],
    },
    {
      provide: ResponderSolicitudArco,
      useFactory: (
        dependencias: DependenciasAtencionConCorreo,
        aportes: RepositorioAportesArco,
        almacen: AlmacenCompiladoArco,
        cancelaciones: RepositorioCancelacionArco,
      ) => new ResponderSolicitudArco({ ...dependencias, aportes, almacen, cancelaciones }),
      inject: [DEPENDENCIAS_ATENCION_ARCO, REPOSITORIO_APORTES_ARCO, ALMACEN_COMPILADO_ARCO, REPOSITORIO_CANCELACION_ARCO],
    },
  ];
}

/** Spec 64: constancia al titular (consumidor de arco.solicitado) y control diario de plazos. Usan AUDITORIA de registrarPuerto. */
export function proveedoresArcoWorker({ dataSource, correoTitular }: ArcoWorkerOpciones): Provider[] {
  const logger = new Logger(CONTEXTO_LOG);
  const informar: Registrar = (mensaje, datos) => logger.log({ evento: mensaje, ...datos });
  return [
    { provide: CORREO_TITULAR_ARCO, ...correoTitular },
    PROVEEDOR_DEPENDENCIAS_ARCO,
    {
      provide: ArcoSolicitadoConsumidor,
      useFactory: (dependencias: DependenciasArco, correo: CorreoTitularArco) =>
        new ArcoSolicitadoConsumidor(
          new EnviarConstanciaArco({
            unidadDeTrabajo: dependencias.unidadDeTrabajo,
            repositorio: dependencias.repositorio,
            correo,
            informar,
          }),
        ),
      inject: [DEPENDENCIAS_ARCO, CORREO_TITULAR_ARCO],
    },
    {
      provide: AlertarPlazosArco,
      useFactory: (dependencias: DependenciasArco) =>
        new AlertarPlazosArco({
          ...dependencias,
          umbrales: new ArcoPorAlertarSql(dataSource),
          informar,
          avisar: (mensaje, datos) => logger.warn({ evento: mensaje, ...datos }),
        }),
      inject: [DEPENDENCIAS_ARCO],
    },
  ];
}
