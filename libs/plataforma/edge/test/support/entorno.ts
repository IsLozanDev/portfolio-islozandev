import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Global, Module, type CanActivate, type ExecutionContext, type INestApplication, type LoggerService } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AUDITORIA, type EntradaAuditoria } from '@vitrina/plataforma/auditoria';
import {
  AlsTenantContext,
  CLOCK,
  EVENT_PUBLISHER,
  ID_GENERATOR,
  InMemoryEventSchemaValidator,
  OutboxPublisher,
  TENANT_CONTEXT,
  TypeOrmUnitOfWork,
  uuidV7,
} from '@vitrina/plataforma/kernel-infra';
import { ENTIDADES_ORG } from '@vitrina/plataforma/org';
import { ContextoTenantInterceptor, PermisoGuard } from '@vitrina/plataforma/seguridad';
import { Redis } from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EdgeModule } from '../../src/edge.module.js';
import { PERMISOS_EDGE } from '../../src/domain/permisos-edge.js';
import { registrarEsquemasEdge } from '../../src/infrastructure/event-schemas.js';
import { ENTIDADES_EDGE } from '../../src/infrastructure/typeorm/entidades.js';
import type { IntervalosCanal } from '../../src/interface/canal.gateway.js';
import type { Equipo } from './equipo.js';
import { createTempDb, REDIS_URL } from './temp-db.js';

export const ANA = '13200000-0000-7000-8000-000000000f01';
const MFA_MAX_EDAD_SEG = 900;
const SEGUNDOS_POR_MINUTO = 60;
const MILISEGUNDOS_POR_SEGUNDO = 1000;

export interface Sesion {
  tenantId: string;
  sucursalId: string;
  aal?: 'aal1' | 'aal2';
}

export interface AgenteRecibido {
  id: string;
  nombre_equipo: string;
  version_agente: string;
  sistema_operativo: string;
  estado: string;
  ultima_conexion_en: string | null;
  revocado_en: string | null;
}

/** Una réplica de la API: las rutas y el canal de edge sobre la base y el Redis compartidos. */
export class Instancia {
  constructor(
    readonly app: INestApplication,
    readonly url: string,
  ) {}

  generarCodigo(sesion: Sesion): request.Test {
    return conSesion(request(this.url).post('/v1/edge/codigos-activacion'), sesion);
  }

  canjear(codigo: string, equipo: Equipo, cambios: Record<string, unknown> = {}, ip = ipAlAzar()): request.Test {
    return request(this.url)
      .post('/v1/edge/enrolamientos')
      .set('X-Forwarded-For', ip)
      .send({ codigo, nombre_equipo: 'CAJA-PC', sistema_operativo: 'Windows 11', version_agente: '0.1.0', llave_publica: equipo.llavePublica, ...cambios });
  }

  listar(sesion: Sesion): request.Test {
    return conSesion(request(this.url).get('/v1/edge/agentes'), sesion);
  }

  revocar(sesion: Sesion, agenteId: string): request.Test {
    return conSesion(request(this.url).post(`/v1/edge/agentes/${agenteId}/revocar`), sesion);
  }

  async enrolar(sesion: Sesion, equipo: Equipo): Promise<string> {
    const { body } = await this.generarCodigo(sesion).expect(201);
    const respuesta = await this.canjear(body.codigo, equipo).expect(201);
    equipo.agenteId = respuesta.body.agente_id;
    return equipo.agenteId;
  }

  async agente(sesion: Sesion, agenteId: string): Promise<AgenteRecibido | undefined> {
    const { body } = await this.listar(sesion).expect(200);
    return (body as AgenteRecibido[]).find((agente) => agente.id === agenteId);
  }
}

export interface OpcionesInstancia {
  redisUrl?: string;
  intervalos?: IntervalosCanal;
}

export interface EntornoEdge {
  dataSource: DataSource;
  redis: Redis;
  auditados: (EntradaAuditoria & { actorId?: string })[];
  /** Todo lo que escribieron los logs. */
  logs: string[];
  /** Sucursales donde el usuario tiene `plat.edge.enrolar`; vacío: en todas. */
  sucursalesConPermiso: Set<string>;
  instancia(opciones?: OpcionesInstancia): Promise<Instancia>;
  /** Un tenant ACTIVO con dos sucursales activas. */
  tenant(sufijo: string): Promise<{ tenantId: string; surco: string; huancayo: string }>;
  outbox(tenantId: string): Promise<{ event_type: string; payload: Record<string, unknown> }[]>;
  avanzarMinutos(minutos: number): void;
  cerrar(): Promise<void>;
}

const ipAlAzar = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

function conSesion(peticion: request.Test, { tenantId, sucursalId, aal = 'aal2' }: Sesion): request.Test {
  return peticion.set('X-Sucursal-Id', sucursalId).set('x-prueba-tenant', tenantId).set('x-prueba-aal', aal);
}

/** Lo que deja AutenticacionGuard: el principal del token. Aquí sale de las cabeceras de prueba. */
class PrincipalDePrueba implements CanActivate {
  canActivate(contexto: ExecutionContext): boolean {
    const solicitud = contexto.switchToHttp().getRequest();
    const tenantId: string | undefined = solicitud.headers['x-prueba-tenant'];
    if (!tenantId) return true;
    const aal: string = solicitud.headers['x-prueba-aal'];
    const amr = aal === 'aal2' ? [{ method: 'totp', timestamp: Math.floor(Date.now() / MILISEGUNDOS_POR_SEGUNDO) }] : [];
    solicitud.principal = { usuarioId: ANA, tenantId, tipo: 'INTERNO', aal, sesionId: 'sesion', amr };
    return true;
  }
}

type DependenciasGuard = ConstructorParameters<typeof PermisoGuard>;

export async function crearEntornoEdge(): Promise<EntornoEdge> {
  const baseTemporal = await createTempDb();
  const dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: [...ENTIDADES_EDGE, ...ENTIDADES_ORG] });
  await dataSource.initialize();
  // Sin el límite de 1 s de `crearClienteRedis`: con el equipo cargado, la preparación fallaba.
  const redis = new Redis(REDIS_URL, { lazyConnect: true });
  await redis.connect();

  const contexto = new AlsTenantContext();
  const unidadDeTrabajo = new TypeOrmUnitOfWork(dataSource, contexto);
  const validador = new InMemoryEventSchemaValidator();
  registrarEsquemasEdge(validador);
  const auditados: EntornoEdge['auditados'] = [];
  const logs: string[] = [];
  const sucursalesConPermiso = new Set<string>();
  const instancias: Instancia[] = [];
  let desfaseMs = 0;

  const anotar = (...partes: unknown[]) => void logs.push(JSON.stringify(partes));
  const registroDePrueba: LoggerService = { log: anotar, warn: anotar, error: anotar, debug: anotar, verbose: anotar };

  class ModuloDePrueba {}
  Global()(ModuloDePrueba);
  Module({
    providers: [
      { provide: TypeOrmUnitOfWork, useValue: unidadDeTrabajo },
      { provide: TENANT_CONTEXT, useValue: contexto },
      { provide: CLOCK, useValue: { now: () => new Date(Date.now() + desfaseMs) } },
      { provide: ID_GENERATOR, useValue: { next: uuidV7 } },
      { provide: EVENT_PUBLISHER, useValue: new OutboxPublisher(unidadDeTrabajo, contexto, validador, { next: uuidV7 }) },
      { provide: AUDITORIA, useValue: { registrar: async (entrada: EntradaAuditoria) => void auditados.push({ ...entrada, actorId: contexto.current().actorId }) } },
    ],
    exports: [TypeOrmUnitOfWork, TENANT_CONTEXT, CLOCK, ID_GENERATOR, EVENT_PUBLISHER, AUDITORIA],
  })(ModuloDePrueba);

  const permisoGuard = () => {
    const resolver = {
      ejecutar: async ({ sucursalId }: { sucursalId: string }) => ({
        permisos: sucursalesConPermiso.size === 0 || sucursalesConPermiso.has(sucursalId) ? [PERMISOS_EDGE.enrolar] : [],
      }),
    } as unknown as DependenciasGuard[1];
    const catalogo = { sensible: async () => true } as unknown as DependenciasGuard[2];
    const bitacora = { registrar: async () => undefined } as unknown as DependenciasGuard[3];
    return new PermisoGuard(new Reflector(), resolver, catalogo, bitacora, unidadDeTrabajo, contexto, MFA_MAX_EDAD_SEG);
  };

  return {
    dataSource,
    redis,
    auditados,
    logs,
    sucursalesConPermiso,
    async instancia({ redisUrl = REDIS_URL, intervalos } = {}) {
      const modulo = await Test.createTestingModule({ imports: [ModuloDePrueba, EdgeModule.registrarApi({ dataSource, redisUrl, intervalos })] }).compile();
      const app = modulo.createNestApplication({ logger: registroDePrueba });
      app.useGlobalGuards(new PrincipalDePrueba(), permisoGuard());
      app.useGlobalInterceptors(new ContextoTenantInterceptor(contexto));
      app.setGlobalPrefix('v1');
      // Cada canje sale de otra IP, salvo en la prueba del límite por minuto.
      app.getHttpAdapter().getInstance().set('trust proxy', true);
      await app.listen(0);
      const { port } = app.getHttpServer().address() as AddressInfo;
      const instancia = new Instancia(app, `http://127.0.0.1:${port}`);
      instancias.push(instancia);
      return instancia;
    },
    tenant: (sufijo) => sembrarTenant(dataSource, sufijo),
    outbox: (tenantId) => dataSource.query('SELECT event_type, payload FROM sync.outbox WHERE tenant_id = $1 ORDER BY occurred_at, event_id', [tenantId]),
    avanzarMinutos: (minutos) => {
      desfaseMs += minutos * SEGUNDOS_POR_MINUTO * MILISEGUNDOS_POR_SEGUNDO;
    },
    async cerrar() {
      for (const { app } of instancias) await app.close();
      redis.disconnect();
      await dataSource.destroy();
      await baseTemporal.drop();
    },
  };
}

async function sembrarTenant(dataSource: DataSource, sufijo: string): Promise<{ tenantId: string; surco: string; huancayo: string }> {
  const id = (grupo: string) => `13200000-0000-7000-${grupo}-${sufijo.padStart(12, '0')}`;
  const [tenantId, empresaId, surco, huancayo] = [id('8001'), id('8002'), id('8003'), id('8004')];
  await dataSource.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, $2, 'ACTIVO', 1)`, [tenantId, `edge-${sufijo}`]);
  await dataSource.query(`INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, '20100070970', 'Edge SAC', 1)`, [empresaId, tenantId]);
  for (const [sucursalId, codigo, nombre] of [
    [surco, 'SUR', 'Surco'],
    [huancayo, 'HYO', 'Huancayo'],
  ]) {
    await dataSource.query(`INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, activo, version) VALUES ($1, $2, $3, $4, $5, true, 1)`, [
      sucursalId,
      tenantId,
      empresaId,
      codigo,
      nombre,
    ]);
  }
  return { tenantId, surco, huancayo };
}
