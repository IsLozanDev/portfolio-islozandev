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
import { CambiarMarco } from './application/cambiar-marco.js';
import { ConsultarDisponibilidad } from './application/consultar-disponibilidad.js';
import { ConsultarPaginasEnlazables } from './application/consultar-paginas-enlazables.js';
import { ConsultarSitios, ListarProductosConSitio } from './application/consultar-sitios.js';
import { CrearSitio } from './application/crear-sitio.js';
import { ConsultarPaginas } from './application/consultar-paginas.js';
import { CrearPagina } from './application/crear-pagina.js';
import type { DependenciasCms } from './application/dependencias-cms.js';
import { DescartarBorrador } from './application/descartar-borrador.js';
import { RegistrarDominioPropio, RetirarDominio, VerificarDominio } from './application/dominios-propios.js';
import { EliminarPagina } from './application/eliminar-pagina.js';
import { GuardarBorrador } from './application/guardar-borrador.js';
import { ListarSitiosDePaginas } from './application/listar-sitios-de-paginas.js';
import { ListarTiposBloque } from './application/listar-tipos-bloque.js';
import { TIPOS_BLOQUE } from './application/ports/tipos-bloque.js';
import { DespublicarPagina, MarcarPortada, PublicarPagina } from './application/publicacion-paginas.js';
import { ResolverSitioPorHost } from './application/resolver-sitio-por-host.js';
import { RegistroTiposBloque, type TipoBloque } from './domain/bloques/tipo-bloque.js';
import { TIPO_BLOQUE_SUCURSALES } from './domain/bloques/tipo-sucursales.js';
import { TIPOS_BLOQUE_ESTATICOS } from './domain/bloques/tipos-estaticos.js';
import { ValidadorContenidoAjv } from './infrastructure/ajv/validador-contenido.ajv.js';
import { ArchivosMarcaArc } from './infrastructure/arc/archivos-marca.arc.js';
import { ArchivosPaginaArc } from './infrastructure/arc/archivos-pagina.arc.js';
import { ResolutorDnsNode } from './infrastructure/dns/resolutor-dns.node.js';
import { ProveedorDominiosSimulado } from './infrastructure/dominios/proveedor-dominios.simulado.js';
import { SuscripcionesOrg } from './infrastructure/org/suscripciones.org.js';
import { NombresProductosSeg } from './infrastructure/seg/nombres-productos.seg.js';
import { DominiosBaseParametros } from './infrastructure/parametros/dominios-base.parametros.js';
import { RepositorioDominiosTypeOrm } from './infrastructure/typeorm/dominios.repositorio.js';
import { LecturaPublicaSql } from './infrastructure/typeorm/lectura-publica.sql.js';
import { RepositorioPaginasTypeOrm } from './infrastructure/typeorm/paginas.repositorio.js';
import { RepositorioSitiosTypeOrm } from './infrastructure/typeorm/sitios.repositorio.js';
import { PaginasController } from './interface/paginas.controller.js';
import { SitioPublicoController } from './interface/sitio-publico.controller.js';
import { SitiosController } from './interface/sitios.controller.js';
import { TiposBloqueController } from './interface/tipos-bloque.controller.js';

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
  /** Los tipos de bloque que aporta cada producto (`<producto>.<nombre>`). Un código repetido hace fallar el arranque. */
  tiposBloque?: readonly TipoBloque[];
}

// Usa los tokens de KernelInfraModule, SeguridadModule y AuditoriaModule (globales), que la app debe importar.
@Module({})
export class CmsModule {
  /** Rutas /v1/cms (specs 83 y 84). La verificación periódica corre en el worker. */
  static registrarApi({ dataSource, imports, tiposBloque = [] }: CmsOpciones): DynamicModule {
    return {
      module: CmsModule,
      imports,
      controllers: [SitiosController, SitioPublicoController, PaginasController, TiposBloqueController],
      providers: [
        { provide: TIPOS_BLOQUE, useValue: [...TIPOS_BLOQUE_ESTATICOS, TIPO_BLOQUE_SUCURSALES, ...tiposBloque] },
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
            tiposRegistrados: readonly TipoBloque[],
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
            paginas: new RepositorioPaginasTypeOrm(unidadDeTrabajo, contexto),
            archivosPagina: new ArchivosPaginaArc(archivos),
            tiposBloque: new RegistroTiposBloque(tiposRegistrados),
            validadorContenido: new ValidadorContenidoAjv(),
          }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA, PARAMETRO_PORT, ARCHIVO_PORT, TIPOS_BLOQUE],
        },
        deCms(ConsultarSitios),
        deCms(ConsultarDisponibilidad),
        deCms(ListarProductosConSitio),
        deCms(CrearSitio),
        deCms(CambiarMarca),
        deCms(CambiarMarco),
        deCms(ConsultarPaginasEnlazables),
        deCms(RegistrarDominioPropio),
        deCms(VerificarDominio),
        deCms(RetirarDominio),
        deCms(ResolverSitioPorHost),
        deCms(ListarTiposBloque),
        deCms(ListarSitiosDePaginas),
        deCms(ConsultarPaginas),
        deCms(CrearPagina),
        deCms(GuardarBorrador),
        deCms(DescartarBorrador),
        deCms(PublicarPagina),
        deCms(DespublicarPagina),
        deCms(MarcarPortada),
        deCms(EliminarPagina),
        { provide: LIMITE_TASA, useValue: LIMITE_RUTA_PUBLICA },
        LimiteTasaGuard,
      ],
    };
  }
}
