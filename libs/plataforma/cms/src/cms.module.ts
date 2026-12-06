import { Module, type DynamicModule, type ModuleMetadata } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { ARCHIVO_PORT, type ArchivoPort } from '@vitrina/plataforma/archivos';
import { AUDITORIA, type AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { Clock, EventPublisher, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, EVENT_PUBLISHER, ID_GENERATOR, TENANT_CONTEXT, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { SuscripcionRepositorioTypeOrm } from '@vitrina/plataforma/org';
import { PARAMETRO_PORT, type ParametroPort } from '@vitrina/plataforma/parametros';
import { LIMITE_TASA, LimiteTasaGuard, type OpcionesLimiteTasa } from '@vitrina/plataforma/seguridad';
import { CambiarMarca } from './application/cambiar-marca.js';
import { ConsultarDisponibilidad } from './application/consultar-disponibilidad.js';
import { ConsultarSitios, ListarProductosConSitio } from './application/consultar-sitios.js';
import { CrearSitio } from './application/crear-sitio.js';
import type { DependenciasCms } from './application/dependencias-cms.js';
import { RegistrarDominioPropio, RetirarDominio, VerificarDominio } from './application/dominios-propios.js';
import { ResolverSitioPorHost } from './application/resolver-sitio-por-host.js';
import { ArchivosMarcaArc } from './infrastructure/arc/archivos-marca.arc.js';
import { ResolutorDnsNode } from './infrastructure/dns/resolutor-dns.node.js';
import { ProveedorDominiosSimulado } from './infrastructure/dominios/proveedor-dominios.simulado.js';
import { SuscripcionesOrg } from './infrastructure/org/suscripciones.org.js';
import { NombresProductosSeg } from './infrastructure/seg/nombres-productos.seg.js';
import { DominiosBaseParametros } from './infrastructure/parametros/dominios-base.parametros.js';
import { RepositorioDominiosTypeOrm } from './infrastructure/typeorm/dominios.repositorio.js';
import { LecturaPublicaSql } from './infrastructure/typeorm/lectura-publica.sql.js';
import { RepositorioSitiosTypeOrm } from './infrastructure/typeorm/sitios.repositorio.js';
import { SitioPublicoController } from './interface/sitio-publico.controller.js';
import { SitiosController } from './interface/sitios.controller.js';

const DEPENDENCIAS_CMS = Symbol('DEPENDENCIAS_CMS');
/** TR-RNF-015 para la ruta pública. El render del 85 consulta desde su servidor: se revisa entonces. */
const LIMITE_RUTA_PUBLICA: OpcionesLimiteTasa = { limite: 60, ventanaMs: 60_000 };

type CasoDeUso<T> = new (dependencias: DependenciasCms) => T;

/** Todos los casos de uso reciben las mismas dependencias. */
const deCms = <T>(Clase: CasoDeUso<T>) => ({
  provide: Clase,
  useFactory: (dependencias: DependenciasCms) => new Clase(dependencias),
  inject: [DEPENDENCIAS_CMS],
});

export interface CmsOpciones {
  /** Para las lecturas entre tenants de la ruta pública y la disponibilidad, fuera de toda transacción. */
  dataSource: Pick<DataSource, 'query'>;
  /** Módulos que exportan PARAMETRO_PORT y ARCHIVO_PORT. */
  imports: ModuleMetadata['imports'];
}

// Usa los tokens de KernelInfraModule, SeguridadModule y AuditoriaModule (globales), que la app debe importar.
@Module({})
export class CmsModule {
  /** Rutas /v1/cms (spec 83). La verificación periódica corre en el worker. */
  static registrarApi({ dataSource, imports }: CmsOpciones): DynamicModule {
    return {
      module: CmsModule,
      imports,
      controllers: [SitiosController, SitioPublicoController],
      providers: [
        {
          provide: DEPENDENCIAS_CMS,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            auditoria: AuditoriaPort,
            parametros: ParametroPort,
            archivos: ArchivoPort,
          ): DependenciasCms => ({
            unidadDeTrabajo,
            contexto,
            reloj,
            ids,
            publicador,
            auditoria,
            sitios: new RepositorioSitiosTypeOrm(unidadDeTrabajo, contexto),
            dominios: new RepositorioDominiosTypeOrm(unidadDeTrabajo, contexto),
            dominiosBase: new DominiosBaseParametros(parametros),
            suscripciones: new SuscripcionesOrg(new SuscripcionRepositorioTypeOrm(unidadDeTrabajo, contexto)),
            nombresProductos: new NombresProductosSeg(unidadDeTrabajo),
            archivosMarca: new ArchivosMarcaArc(archivos),
            lecturaPublica: new LecturaPublicaSql(dataSource),
            proveedorDominios: new ProveedorDominiosSimulado(),
            resolutorDns: new ResolutorDnsNode(),
          }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA, PARAMETRO_PORT, ARCHIVO_PORT],
        },
        deCms(ConsultarSitios),
        deCms(ConsultarDisponibilidad),
        deCms(ListarProductosConSitio),
        deCms(CrearSitio),
        deCms(CambiarMarca),
        deCms(RegistrarDominioPropio),
        deCms(VerificarDominio),
        deCms(RetirarDominio),
        deCms(ResolverSitioPorHost),
        { provide: LIMITE_TASA, useValue: LIMITE_RUTA_PUBLICA },
        LimiteTasaGuard,
      ],
    };
  }
}
