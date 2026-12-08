import { Logger, type ModuleMetadata, type Provider } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Clock, EventPublisher, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, EVENT_PUBLISHER, TENANT_CONTEXT, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { AlertarPlazosArco } from './application/arco/alertar-plazos-arco.js';
import { ConsultarSolicitudArco } from './application/arco/consultar-solicitud-arco.js';
import type { DependenciasArco } from './application/arco/dependencias-arco.js';
import { EnviarConstanciaArco } from './application/arco/enviar-constancia-arco.js';
import { ListarSolicitudesArco, type DependenciasConsultaArco } from './application/arco/listar-solicitudes-arco.js';
import { RegistrarSolicitudArco } from './application/arco/registrar-solicitud-arco.js';
import type { Registrar } from './application/incidentes/dependencias-incidentes.js';
import { AUDITORIA, type AuditoriaPort } from './application/ports/auditoria.port.js';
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
import { RepositorioSolicitudesArcoTypeOrm } from './infrastructure/typeorm/repositorio-solicitudes-arco.typeorm.js';
import { ArcoSolicitadoConsumidor } from './interface/arco-solicitado.consumidor.js';

const CONTEXTO_LOG = 'Auditoria';
const DEPENDENCIAS_ARCO = Symbol('DEPENDENCIAS_ARCO');
const DEPENDENCIAS_CONSULTA_ARCO = Symbol('DEPENDENCIAS_CONSULTA_ARCO');

/** Lo que el registro ARCO necesita de arc, per, cfg y cat: lo arma apps/api (PL-10). */
export interface ArcoApiOpciones {
  /** Los módulos que dan ARCHIVO_PORT, PERSONA_PORT, PARAMETRO_PORT y CALENDARIO_PORT a las fábricas. */
  imports: ModuleMetadata['imports'];
  documentoIdentidad: FabricaDe<DocumentoIdentidadArco>;
  titularPersona: FabricaDe<TitularPersona>;
  plazos: FabricaDe<PlazosArco>;
  calendario: FabricaDe<CalendarioArco>;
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

type CasoDeConsultaArco<T> = new (dependencias: DependenciasConsultaArco) => T;

const deConsultaArco = <T>(Clase: CasoDeConsultaArco<T>): Provider => ({
  provide: Clase,
  useFactory: (dependencias: DependenciasConsultaArco) => new Clase(dependencias),
  inject: [DEPENDENCIAS_CONSULTA_ARCO],
});

/** Spec 64: rutas /v1/aud/arco. Usan AUDITORIA, global desde registrarApi. */
export function proveedoresArcoApi({ documentoIdentidad, titularPersona, plazos, calendario }: ArcoApiOpciones): Provider[] {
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
    deConsultaArco(ListarSolicitudesArco),
    deConsultaArco(ConsultarSolicitudArco),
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
