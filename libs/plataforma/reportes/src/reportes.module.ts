import { Module, type DynamicModule } from '@nestjs/common';
import { AUDITORIA, type AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { Clock, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, TENANT_CONTEXT, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { ALCANCE_ACTOR, ResolverPermisos, type AlcanceActor } from '@vitrina/plataforma/seguridad';
import { ConsultarReporte } from './application/consultar-reporte.js';
import type { DependenciasReportes } from './application/dependencias-reportes.js';
import { EjecutarReporte } from './application/ejecutar-reporte.js';
import { ListarReportes } from './application/listar-reportes.js';
import { PermisosDelActorSeg } from './infrastructure/permisos-del-actor.seg.js';
import { LecturaDefinicionesReporteTypeOrm } from './infrastructure/typeorm/lectura-definiciones.typeorm.js';
import { MotorReportesTypeOrm } from './infrastructure/typeorm/motor-reportes.typeorm.js';
import { ReportesController } from './interface/reportes.controller.js';

const DEPENDENCIAS_REPORTES = Symbol('DEPENDENCIAS_REPORTES');
type CasoDeUso<T> = new (dependencias: DependenciasReportes) => T;

/** Los tres casos de uso reciben las mismas dependencias. */
const deReportes = <T>(Clase: CasoDeUso<T>) => ({
  provide: Clase,
  useFactory: (dependencias: DependenciasReportes) => new Clase(dependencias),
  inject: [DEPENDENCIAS_REPORTES],
});

// Usa los tokens de KernelInfraModule, SeguridadModule y AuditoriaModule (globales), que la app debe importar.
@Module({})
export class ReportesModule {
  /** Rutas /v1/rep (spec 80). El registro de definiciones lo hace el CLI del manifiesto, sin módulo. */
  static registrarApi(): DynamicModule {
    return {
      module: ReportesModule,
      controllers: [ReportesController],
      providers: [
        {
          provide: DEPENDENCIAS_REPORTES,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            alcanceActor: AlcanceActor,
            resolverPermisos: ResolverPermisos,
            auditoria: AuditoriaPort,
          ): DependenciasReportes => ({
            unidadDeTrabajo,
            contexto,
            reloj,
            alcanceActor,
            auditoria,
            lectura: new LecturaDefinicionesReporteTypeOrm(unidadDeTrabajo),
            permisos: new PermisosDelActorSeg(contexto, resolverPermisos),
            motor: new MotorReportesTypeOrm(unidadDeTrabajo),
          }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ALCANCE_ACTOR, ResolverPermisos, AUDITORIA],
        },
        deReportes(ListarReportes),
        deReportes(ConsultarReporte),
        deReportes(EjecutarReporte),
      ],
    };
  }
}
