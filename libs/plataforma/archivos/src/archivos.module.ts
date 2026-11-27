import { Logger, Module, type DynamicModule, type InjectionToken, type ModuleMetadata, type OnModuleDestroy } from '@nestjs/common';
import { AUDITORIA, type AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { Clock, EventPublisher, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, EVENT_PUBLISHER, ID_GENERATOR, TENANT_CONTEXT, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { crearClienteRedis } from '@vitrina/plataforma/seguridad';
import type { Redis } from 'ioredis';
import { AnalizarArchivo } from './application/analizar-archivo.js';
import { ConfirmarCarga } from './application/confirmar-carga.js';
import { ConfirmarVersion } from './application/confirmar-version.js';
import { ConsultarEstadoArchivo } from './application/consultar-estado.js';
import type { DependenciasArchivos } from './application/dependencias-archivos.js';
import { GuardarArchivoSistema } from './application/guardar-archivo-sistema.js';
import { LeerArchivoSistema } from './application/leer-archivo-sistema.js';
import { EmitirUrlDescarga, type DependenciasDescarga } from './application/emitir-url-descarga.js';
import { LimpiarCargasPendientes } from './application/limpiar-cargas-pendientes.js';
import { ListarCategorias } from './application/listar-categorias.js';
import { ListarVersiones } from './application/listar-versiones.js';
import { MarcarVersionVigente, type DependenciasVersionVigente } from './application/marcar-version-vigente.js';
import type { AnalizadorAntivirus, SaludAntivirus } from './application/ports/analizador-antivirus.js';
import { ARCHIVO_PORT, type ArchivoPort } from './application/ports/archivo.port.js';
import { ARCHIVO_SISTEMA_PORT, type ArchivoSistemaPort } from './application/ports/archivo-sistema.port.js';
import type { AlmacenArchivos } from './application/ports/almacen-archivos.js';
import { AUTORIZADORES_ENTIDAD, type AutorizadorEntidad } from './application/ports/autorizador-entidad.js';
import type { CanalAnalisis } from './application/ports/canal-analisis.js';
import { ReencolarAnalisisAtascados } from './application/reencolar-analisis-atascados.js';
import { SeguirAnalisis, type DependenciasSeguimiento } from './application/seguir-analisis.js';
import { ServicioArchivos } from './application/servicio-archivos.js';
import { SolicitarCarga } from './application/solicitar-carga.js';
import { SolicitarVersion } from './application/solicitar-version.js';
import { AnalizadorClamav, type MedicionAntivirus } from './infrastructure/antivirus/analizador-clamav.js';
import { AnalizadorFirmaEicar } from './infrastructure/antivirus/analizador-firma-eicar.js';
import { abrirColaAnalisis, EVENTO_ERROR_COLA_ANALISIS, type ColaAnalisisAbierta } from './infrastructure/bullmq/cola-analisis.bullmq.js';
import { AlmacenArchivosSupabase, type OpcionesAlmacenSupabase } from './infrastructure/supabase/almacen-archivos.supabase.js';
import { CanalAnalisisRedis } from './infrastructure/redis/canal-analisis.redis.js';
import { DetectorTipoFileType } from './infrastructure/tipo/detector-tipo.file-type.js';
import { ArchivosAtascadosSql } from './infrastructure/typeorm/archivos-atascados.sql.js';
import { RepositorioArchivosTypeOrm } from './infrastructure/typeorm/archivos.repositorio.js';
import { CargasPendientesSql, type EjecutorSql } from './infrastructure/typeorm/cargas-pendientes.sql.js';
import { ArchivosController } from './interface/archivos.controller.js';
import type { MotorAntivirus, OpcionesAntivirus } from './interface/entorno-archivos.js';

const DEPENDENCIAS_ARCHIVOS = Symbol('DependenciasArchivos');
/** Las pruebas de integración de la app los reemplazan por el almacén en memoria y una cola sin Redis. */
export const ALMACEN_ARCHIVOS = Symbol('AlmacenArchivos');
export const COLA_ANALISIS_ABIERTA = Symbol('ColaAnalisisAbierta');
/** El antivirus del worker visto como `SaludAntivirus`, para el PING de arranque. */
export const SALUD_ANTIVIRUS = Symbol('SaludAntivirus');
const ANTIVIRUS = Symbol('AnalizadorAntivirus');
export const EVENTO_ANALISIS_ANTIVIRUS = 'arc.antivirus.analisis';
/** Las pruebas de la app lo reemplazan por CanalAnalisisMemoria. */
export const CANAL_ANALISIS = Symbol('CanalAnalisis');
const CLIENTE_REDIS_ARC = Symbol('ClienteRedisArc');
export const EVENTO_ERROR_CANAL_ANALISIS = 'arc.analisis.canal_error';

/** Fábrica de un proveedor que arma la app con sus propios tokens. */
export interface FabricaDe<Proveedor> {
  useFactory: (...dependencias: never[]) => Proveedor;
  inject?: InjectionToken[];
}

export interface ArchivosOpciones {
  /** Cola `arc-analisis`: la API encola, el worker procesa. */
  redisUrl: string;
  /** Secret key del proyecto: firma las URL de carga y descarga del bucket privado (regla 9). */
  supabase: { url: string; secretKey: string };
  bucket: string;
  /** Los autorizadores que registra cada producto para su `entidad_tipo`. Por defecto ninguno. */
  autorizadores?: FabricaDe<AutorizadorEntidad[]>;
  /** Módulos que exportan lo que inyecta la fábrica de autorizadores. */
  imports?: ModuleMetadata['imports'];
}

/** Lo que necesita el worker: lee y borra objetos con la secret key (regla 9). */
export interface ArchivosWorkerOpciones {
  /** Para listar las cargas pendientes y los análisis atascados de todos los tenants, fuera de toda transacción. */
  dataSource: EjecutorSql;
  /** Cola `arc-analisis`: el barrido de análisis atascados reencola. */
  redisUrl: string;
  antivirus: OpcionesAntivirus;
  supabase: { url: string; secretKey: string };
  bucket: string;
}

type DependenciasApi = DependenciasArchivos & DependenciasDescarga & DependenciasVersionVigente & DependenciasSeguimiento;

function proveedorAlmacen(opciones: OpcionesAlmacenSupabase) {
  return {
    provide: ALMACEN_ARCHIVOS,
    useFactory: (reloj: Clock): AlmacenArchivos => AlmacenArchivosSupabase.conectar(opciones, reloj),
    inject: [CLOCK],
  };
}

/** La carga (spec 52) y la lectura (spec 53) desde el servidor, en la API y en el worker. */
const proveedorArchivoSistema = {
  provide: ARCHIVO_SISTEMA_PORT,
  useFactory: (
    unidadDeTrabajo: TypeOrmUnitOfWork,
    contexto: TenantContext,
    ids: IdGenerator,
    publicador: EventPublisher,
    almacen: AlmacenArchivos,
  ): ArchivoSistemaPort => {
    const archivos = new RepositorioArchivosTypeOrm(unidadDeTrabajo, contexto);
    const guardado = new GuardarArchivoSistema({ unidadDeTrabajo, contexto, ids, publicador, archivos, almacen });
    const lectura = new LeerArchivoSistema({ unidadDeTrabajo, archivos, almacen });
    return { guardar: (comando) => guardado.guardar(comando), leer: (archivoId) => lectura.leer(archivoId) };
  },
  inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, ID_GENERATOR, EVENT_PUBLISHER, ALMACEN_ARCHIVOS],
};

/** Cierra la cola de análisis con la app (app.close() en pruebas y apagado). */
class CierreColaAnalisis implements OnModuleDestroy {
  constructor(private readonly abierta: ColaAnalisisAbierta) {}

  onModuleDestroy(): Promise<void> {
    return this.abierta.cerrar();
  }
}

const sinAutorizadores: FabricaDe<AutorizadorEntidad[]> = { useFactory: () => [] };

/** Cierra la conexión del canal del análisis con la app. */
class CierreRedisArc implements OnModuleDestroy {
  constructor(private readonly redis: Redis) {}

  onModuleDestroy(): void {
    this.redis.disconnect();
  }
}

/** Solo el nombre del error: el mensaje de Redis puede llevar la URL con su clave (TR-RNF-026). */
function avisarErrorCanal(logger: Logger, error: unknown): void {
  logger.warn({ evento: EVENTO_ERROR_CANAL_ANALISIS, error: error instanceof Error ? error.name : 'desconocido' });
}

function proveedoresCanal(redisUrl: string, logger: Logger) {
  return [
    { provide: CLIENTE_REDIS_ARC, useFactory: (): Redis => crearClienteRedis(redisUrl, (error) => avisarErrorCanal(logger, error)) },
    { provide: CierreRedisArc, useFactory: (redis: Redis) => new CierreRedisArc(redis), inject: [CLIENTE_REDIS_ARC] },
    { provide: CANAL_ANALISIS, useFactory: (redis: Redis): CanalAnalisis => new CanalAnalisisRedis(redis), inject: [CLIENTE_REDIS_ARC] },
  ];
}

function proveedoresCola(redisUrl: string, logger: Logger) {
  return [
    {
      provide: COLA_ANALISIS_ABIERTA,
      // Solo el nombre del error: el mensaje de Redis puede llevar la URL con su clave.
      useFactory: (): ColaAnalisisAbierta =>
        abrirColaAnalisis(redisUrl, (error) => logger.warn({ evento: EVENTO_ERROR_COLA_ANALISIS, error: error.name })),
    },
    {
      provide: CierreColaAnalisis,
      useFactory: (abierta: ColaAnalisisAbierta) => new CierreColaAnalisis(abierta),
      inject: [COLA_ANALISIS_ABIERTA],
    },
  ];
}

/** TR-RNF-026: motor, resultado, duración y bytes; nunca el nombre, el contenido ni la respuesta de clamd. */
function registrarAnalisis(logger: Logger, motor: MotorAntivirus, medicion: MedicionAntivirus): void {
  const datos = {
    evento: EVENTO_ANALISIS_ANTIVIRUS,
    motor,
    resultado: medicion.resultado,
    duracion_ms: medicion.duracionMs,
    bytes: medicion.bytes,
    ...(medicion.codigoError ? { codigo_error: medicion.codigoError } : {}),
  };
  if (medicion.resultado === 'ERROR') return logger.warn(datos);
  logger.log(datos);
}

function crearAntivirus(opciones: OpcionesAntivirus, logger: Logger): AnalizadorAntivirus & SaludAntivirus {
  if (opciones.motor === 'eicar') return new AnalizadorFirmaEicar();
  const { motor, ...conexion } = opciones;
  return new AnalizadorClamav({ ...conexion, alAnalizar: (medicion) => registrarAnalisis(logger, motor, medicion) });
}

// Usa los tokens de KernelInfraModule, SeguridadModule y AuditoriaModule (los tres globales), que la app
// debe importar. Las entidades ENTIDADES_ARC van en el DataSource de la app.
@Module({})
export class ArchivosModule {
  static register(opciones: ArchivosOpciones): DynamicModule {
    const logger = new Logger('Archivos');
    return {
      module: ArchivosModule,
      imports: opciones.imports,
      controllers: [ArchivosController],
      providers: [
        { provide: AUTORIZADORES_ENTIDAD, ...(opciones.autorizadores ?? sinAutorizadores) },
        proveedorAlmacen({ ...opciones.supabase, bucket: opciones.bucket }),
        proveedorArchivoSistema,
        ...proveedoresCola(opciones.redisUrl, logger),
        ...proveedoresCanal(opciones.redisUrl, logger),
        {
          provide: DEPENDENCIAS_ARCHIVOS,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            auditoria: AuditoriaPort,
            autorizadores: AutorizadorEntidad[],
            almacen: AlmacenArchivos,
            abierta: ColaAnalisisAbierta,
            publicador: EventPublisher,
            canal: CanalAnalisis,
          ): DependenciasApi => ({
            unidadDeTrabajo,
            contexto,
            reloj,
            ids,
            archivos: new RepositorioArchivosTypeOrm(unidadDeTrabajo, contexto),
            almacen,
            cola: abierta.cola,
            autorizadores,
            auditoria,
            publicador,
            canal,
          }),
          inject: [
            TypeOrmUnitOfWork,
            TENANT_CONTEXT,
            CLOCK,
            ID_GENERATOR,
            AUDITORIA,
            AUTORIZADORES_ENTIDAD,
            ALMACEN_ARCHIVOS,
            COLA_ANALISIS_ABIERTA,
            EVENT_PUBLISHER,
            CANAL_ANALISIS,
          ],
        },
        {
          provide: SolicitarCarga,
          useFactory: (dependencias: DependenciasApi) => new SolicitarCarga(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: ConfirmarCarga,
          useFactory: (dependencias: DependenciasApi) => new ConfirmarCarga(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: SolicitarVersion,
          useFactory: (dependencias: DependenciasApi) => new SolicitarVersion(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: ConfirmarVersion,
          useFactory: (dependencias: DependenciasApi) => new ConfirmarVersion(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: ListarVersiones,
          useFactory: (dependencias: DependenciasApi) => new ListarVersiones(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: MarcarVersionVigente,
          useFactory: (dependencias: DependenciasApi) => new MarcarVersionVigente(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: SeguirAnalisis,
          useFactory: (dependencias: DependenciasApi) => new SeguirAnalisis(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: ListarCategorias,
          useFactory: (dependencias: DependenciasApi) => new ListarCategorias(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: ConsultarEstadoArchivo,
          useFactory: (dependencias: DependenciasApi) => new ConsultarEstadoArchivo(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: EmitirUrlDescarga,
          useFactory: (dependencias: DependenciasApi) => new EmitirUrlDescarga(dependencias),
          inject: [DEPENDENCIAS_ARCHIVOS],
        },
        {
          provide: ARCHIVO_PORT,
          useFactory: (
            solicitarCarga: SolicitarCarga,
            confirmarCarga: ConfirmarCarga,
            solicitarVersion: SolicitarVersion,
            confirmarVersion: ConfirmarVersion,
            listarVersiones: ListarVersiones,
            marcarVersionVigente: MarcarVersionVigente,
            emitirUrlDescarga: EmitirUrlDescarga,
            consultarEstado: ConsultarEstadoArchivo,
          ): ArchivoPort =>
            new ServicioArchivos({
              solicitarCarga,
              confirmarCarga,
              solicitarVersion,
              confirmarVersion,
              listarVersiones,
              marcarVersionVigente,
              emitirUrlDescarga,
              consultarEstado,
            }),
          inject: [
            SolicitarCarga,
            ConfirmarCarga,
            SolicitarVersion,
            ConfirmarVersion,
            ListarVersiones,
            MarcarVersionVigente,
            EmitirUrlDescarga,
            ConsultarEstadoArchivo,
          ],
        },
      ],
      exports: [ARCHIVO_PORT, ARCHIVO_SISTEMA_PORT],
    };
  }

  /**
   * El análisis de la cola `arc-analisis`, el reencolado de análisis atascados y la limpieza diaria de cargas
   * pendientes, para apps/worker. El antivirus lo elige `opciones.antivirus` (spec 34). Usa los tokens de
   * KernelInfraModule (global).
   */
  static registrarWorker(opciones: ArchivosWorkerOpciones): DynamicModule {
    const logger = new Logger('Archivos');
    return {
      module: ArchivosModule,
      providers: [
        proveedorAlmacen({ ...opciones.supabase, bucket: opciones.bucket }),
        proveedorArchivoSistema,
        ...proveedoresCola(opciones.redisUrl, logger),
        ...proveedoresCanal(opciones.redisUrl, logger),
        { provide: ANTIVIRUS, useFactory: () => crearAntivirus(opciones.antivirus, logger) },
        { provide: SALUD_ANTIVIRUS, useExisting: ANTIVIRUS },
        {
          provide: AnalizarArchivo,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            publicador: EventPublisher,
            almacen: AlmacenArchivos,
            antivirus: AnalizadorAntivirus,
            canal: CanalAnalisis,
          ) =>
            new AnalizarArchivo({
              unidadDeTrabajo,
              contexto,
              publicador,
              archivos: new RepositorioArchivosTypeOrm(unidadDeTrabajo, contexto),
              almacen,
              detector: new DetectorTipoFileType(),
              antivirus,
              canal,
              alFallarCanal: (error) => avisarErrorCanal(logger, error),
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, EVENT_PUBLISHER, ALMACEN_ARCHIVOS, ANTIVIRUS, CANAL_ANALISIS],
        },
        {
          provide: ReencolarAnalisisAtascados,
          useFactory: (reloj: Clock, abierta: ColaAnalisisAbierta) =>
            new ReencolarAnalisisAtascados({ reloj, atascados: new ArchivosAtascadosSql(opciones.dataSource), cola: abierta.cola }),
          inject: [CLOCK, COLA_ANALISIS_ABIERTA],
        },
        {
          provide: LimpiarCargasPendientes,
          useFactory: (unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, reloj: Clock, almacen: AlmacenArchivos) =>
            new LimpiarCargasPendientes({
              unidadDeTrabajo,
              contexto,
              reloj,
              archivos: new RepositorioArchivosTypeOrm(unidadDeTrabajo, contexto),
              almacen,
              cargasPendientes: new CargasPendientesSql(opciones.dataSource),
            }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ALMACEN_ARCHIVOS],
        },
      ],
      exports: [AnalizarArchivo, LimpiarCargasPendientes, ReencolarAnalisisAtascados, SALUD_ANTIVIRUS, ARCHIVO_SISTEMA_PORT],
    };
  }
}
