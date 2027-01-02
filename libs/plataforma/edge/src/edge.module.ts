import { Logger, Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { AUDITORIA, type AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { Clock, EventPublisher, IdGenerator, TenantContext } from '@vitrina/plataforma/kernel';
import { CLOCK, EVENT_PUBLISHER, ID_GENERATOR, TENANT_CONTEXT, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import { LecturaOrganizacionTypeOrm } from '@vitrina/plataforma/org';
import { crearClienteRedis, LIMITE_TASA, LimiteTasaGuard, type OpcionesLimiteTasa } from '@vitrina/plataforma/seguridad';
import { AutenticarConexion } from './application/autenticar-conexion.js';
import type { DependenciasEdge } from './application/dependencias-edge.js';
import { EnrolarAgente } from './application/enrolar-agente.js';
import { GenerarCodigo } from './application/generar-codigo.js';
import { ListarAgentes } from './application/listar-agentes.js';
import { RegistrarConexion } from './application/registrar-conexion.js';
import { RevocarAgente } from './application/revocar-agente.js';
import { VerificadorTokenJose } from './infrastructure/jose/verificador-token.jose.js';
import { SucursalesOrg } from './infrastructure/org/sucursales.org.js';
import { crearClientesAdaptador } from './infrastructure/redis/clientes-adaptador.js';
import { PresenciaAgentesRedis } from './infrastructure/redis/presencia-agentes.redis.js';
import { TokensUsadosRedis } from './infrastructure/redis/tokens-usados.redis.js';
import { RegistroEdgeNest } from './infrastructure/registro.nest.js';
import { CanalAgentesSocketIo } from './infrastructure/socket-io/canal-agentes.socket-io.js';
import { RepositorioAgentesTypeOrm } from './infrastructure/typeorm/agentes.repositorio.js';
import { RepositorioCodigosTypeOrm } from './infrastructure/typeorm/codigos.repositorio.js';
import { LecturaSinTenantSql } from './infrastructure/typeorm/lectura-sin-tenant.sql.js';
import { AgentesController } from './interface/agentes.controller.js';
import { CanalGateway, INTERVALOS_CANAL, INTERVALOS_CANAL_POR_DEFECTO, type IntervalosCanal } from './interface/canal.gateway.js';
import { EnrolamientosController } from './interface/enrolamientos.controller.js';

const DEPENDENCIAS_EDGE = Symbol('DEPENDENCIAS_EDGE');
const CONEXIONES_REDIS_EDGE = Symbol('CONEXIONES_REDIS_EDGE');
/** TR-RNF-015 para el canje, por réplica. */
const LIMITE_CANJE: OpcionesLimiteTasa = { limite: 10, ventanaMs: 60_000 };
const EVENTO_ERROR_REDIS = 'edge.redis.error';

interface ConexionesRedis {
  presencia: Redis;
  publicador: Redis;
  suscriptor: Redis;
}

type CasoDeUso<T> = new (dependencias: DependenciasEdge) => T;

/** Todos los casos de uso reciben las mismas dependencias. */
const deEdge = <T>(Clase: CasoDeUso<T>) => ({
  provide: Clase,
  useFactory: (dependencias: DependenciasEdge) => new Clase(dependencias),
  inject: [DEPENDENCIAS_EDGE],
});

export interface EdgeOpciones {
  /** Para las lecturas de quien todavía no tiene tenant, fuera de toda transacción. */
  dataSource: Pick<DataSource, 'query'>;
  redisUrl: string;
  /** Solo las pruebas los acortan. */
  intervalos?: IntervalosCanal;
}

/** Al final del cierre: las desconexiones de los agentes todavía usan Redis. */
class CierreRedisEdge implements OnApplicationShutdown {
  constructor(private readonly conexiones: ConexionesRedis) {}

  onApplicationShutdown(): void {
    for (const conexion of Object.values(this.conexiones)) conexion.disconnect();
  }
}

/** Los errores de conexión van al log solo por nombre: el mensaje puede traer la URL (RNF-026). Conectan al primer uso. */
function abrirConexiones(redisUrl: string): ConexionesRedis {
  const logger = new Logger('Edge');
  const alFallar = (error: Error) => logger.warn({ evento: EVENTO_ERROR_REDIS, error: error.name });
  const presencia = crearClienteRedis(redisUrl, alFallar);
  return { presencia, ...crearClientesAdaptador(presencia, alFallar) };
}

// Usa los tokens de KernelInfraModule, SeguridadModule y AuditoriaModule (globales), que la app debe importar.
@Module({})
export class EdgeModule {
  /** Rutas /v1/edge y el canal Socket.IO de los agentes (spec 132). */
  static registrarApi({ dataSource, redisUrl, intervalos = INTERVALOS_CANAL_POR_DEFECTO }: EdgeOpciones): DynamicModule {
    return {
      module: EdgeModule,
      controllers: [AgentesController, EnrolamientosController],
      providers: [
        { provide: CONEXIONES_REDIS_EDGE, useFactory: () => abrirConexiones(redisUrl) },
        { provide: CierreRedisEdge, useFactory: (conexiones: ConexionesRedis) => new CierreRedisEdge(conexiones), inject: [CONEXIONES_REDIS_EDGE] },
        {
          provide: CanalAgentesSocketIo,
          useFactory: ({ publicador, suscriptor }: ConexionesRedis) => new CanalAgentesSocketIo(publicador, suscriptor),
          inject: [CONEXIONES_REDIS_EDGE],
        },
        {
          provide: DEPENDENCIAS_EDGE,
          useFactory: (
            unidadDeTrabajo: TypeOrmUnitOfWork,
            contexto: TenantContext,
            reloj: Clock,
            ids: IdGenerator,
            publicador: EventPublisher,
            auditoria: AuditoriaPort,
            { presencia }: ConexionesRedis,
            canal: CanalAgentesSocketIo,
          ): DependenciasEdge => ({
            unidadDeTrabajo,
            contexto,
            reloj,
            ids,
            publicador,
            auditoria,
            agentes: new RepositorioAgentesTypeOrm(unidadDeTrabajo, contexto),
            codigos: new RepositorioCodigosTypeOrm(unidadDeTrabajo, contexto),
            sucursales: new SucursalesOrg(new LecturaOrganizacionTypeOrm(unidadDeTrabajo, contexto)),
            lecturaSinTenant: new LecturaSinTenantSql(dataSource),
            presencia: new PresenciaAgentesRedis(presencia),
            tokensUsados: new TokensUsadosRedis(presencia),
            verificadorToken: new VerificadorTokenJose(),
            canal,
            registro: new RegistroEdgeNest(),
          }),
          inject: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA, CONEXIONES_REDIS_EDGE, CanalAgentesSocketIo],
        },
        deEdge(GenerarCodigo),
        deEdge(EnrolarAgente),
        deEdge(ListarAgentes),
        deEdge(RevocarAgente),
        deEdge(AutenticarConexion),
        deEdge(RegistrarConexion),
        { provide: INTERVALOS_CANAL, useValue: intervalos },
        CanalGateway,
        { provide: LIMITE_TASA, useValue: LIMITE_CANJE },
        LimiteTasaGuard,
      ],
    };
  }
}
