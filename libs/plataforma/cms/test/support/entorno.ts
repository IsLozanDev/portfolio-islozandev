import { DataSource } from 'typeorm';
import type { EntradaAuditoria } from '@vitrina/plataforma/auditoria';
import { AlsTenantContext, InMemoryEventSchemaValidator, OutboxPublisher, TypeOrmUnitOfWork, uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { SuscripcionRepositorioTypeOrm } from '@vitrina/plataforma/org';
import type { DependenciasCms } from '../../src/application/dependencias-cms.js';
import {
  ENTIDAD_ARCHIVO_SITIO,
  VIGENCIA_URL_MARCA_SEGUNDOS,
  type ArchivosMarca,
  type MotivoArchivoInvalido,
} from '../../src/application/ports/archivos-marca.js';
import type { ResolutorDns } from '../../src/application/ports/resolutor-dns.js';
import { ProveedorDominiosSimulado } from '../../src/infrastructure/dominios/proveedor-dominios.simulado.js';
import { registrarEsquemasCms } from '../../src/infrastructure/event-schemas.js';
import { SuscripcionesOrg } from '../../src/infrastructure/org/suscripciones.org.js';
import { NombresProductosSeg } from '../../src/infrastructure/seg/nombres-productos.seg.js';
import { ENTIDADES_CMS } from '../../src/infrastructure/typeorm/entidades.js';
import { RepositorioDominiosTypeOrm } from '../../src/infrastructure/typeorm/dominios.repositorio.js';
import { LecturaPublicaSql } from '../../src/infrastructure/typeorm/lectura-publica.sql.js';
import { RepositorioSitiosTypeOrm } from '../../src/infrastructure/typeorm/sitios.repositorio.js';
import { createTempDb, type TempDb } from './temp-db.js';

export const ANA = '83000000-0000-7000-8000-000000000f01';
export const DOMINIOS_BASE_POR_DEFECTO = { REST: 'sazonpos.pe', PSI: 'psicoagenda.pe' };
const MILISEGUNDOS_POR_SEGUNDO = 1000;

/** Lo que ARC sabría de un archivo de marca: el doble responde con esto. */
export interface ArchivoDeMarca {
  categoria: string;
  entidadTipo: string;
  entidadId: string;
  estado: string;
}

export interface FilaOutbox {
  event_type: string;
  aggregate_id: string;
  payload: Record<string, unknown>;
}

/** Base temporal con db/ aplicado y los casos de uso de cms sobre TypeORM real y el outbox real. ARC, CFG y AUD son dobles. */
export interface EntornoCms {
  dataSource: DataSource;
  dependencias: DependenciasCms;
  auditados: EntradaAuditoria[];
  dominiosBase: Record<string, string>;
  /** Archivos de marca por id, por tenant: ARC solo ve los del tenant del contexto. */
  archivos: Map<string, ArchivoDeMarca & { tenantId: string }>;
  en<T>(tenantId: string, trabajo: () => Promise<T>): Promise<T>;
  /** Un tenant nuevo con suscripciones a los productos dados (estado ACTIVA por defecto). */
  tenant(sufijo: string, suscripciones: Record<string, string>): Promise<string>;
  outbox(tenantId: string): Promise<FilaOutbox[]>;
  /** Mueve el reloj de los casos de uso; el de la base no cambia. */
  avanzarReloj(milisegundos: number): void;
  /** Registros que el resolutor DNS de prueba encuentra, por tipo y nombre. */
  dns: Map<string, string[]>;
  /** Nombres cuya consulta DNS falla con un error de red. */
  dnsCaido: Set<string>;
  cerrar(): Promise<void>;
}

export async function crearEntornoCms(): Promise<EntornoCms> {
  const baseTemporal: TempDb = await createTempDb();
  const dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_CMS });
  await dataSource.initialize();
  const contexto = new AlsTenantContext();
  const unidadDeTrabajo = new TypeOrmUnitOfWork(dataSource, contexto);
  const validador = new InMemoryEventSchemaValidator();
  registrarEsquemasCms(validador);
  let desfaseMs = 0;
  const reloj = { now: () => new Date(Date.now() + desfaseMs) };
  const dns = new Map<string, string[]>();
  const dnsCaido = new Set<string>();
  const consultarDns = async (tipo: string, nombre: string) => {
    if (dnsCaido.has(nombre)) throw Object.assign(new Error('tiempo agotado'), { code: 'ETIMEOUT' });
    return dns.get(`${tipo} ${nombre}`) ?? [];
  };
  const resolutorDns: ResolutorDns = { cname: (nombre) => consultarDns('CNAME', nombre), txt: (nombre) => consultarDns('TXT', nombre) };
  const auditados: EntradaAuditoria[] = [];
  const dominiosBase: Record<string, string> = { ...DOMINIOS_BASE_POR_DEFECTO };
  const archivos = new Map<string, ArchivoDeMarca & { tenantId: string }>();

  const archivoDelTenant = (archivoId: string) => {
    const archivo = archivos.get(archivoId);
    return archivo && archivo.tenantId === contexto.current().tenantId ? archivo : undefined;
  };
  const archivosMarca: ArchivosMarca = {
    motivoInvalido: async (archivoId, sitioId, categoria): Promise<MotivoArchivoInvalido | null> => {
      const archivo = archivoDelTenant(archivoId);
      if (!archivo) return 'NO_ENCONTRADO';
      if (archivo.categoria !== categoria) return 'CATEGORIA';
      if (archivo.entidadTipo !== ENTIDAD_ARCHIVO_SITIO || archivo.entidadId !== sitioId) return 'OTRA_ENTIDAD';
      return archivo.estado === 'DISPONIBLE' ? null : 'NO_DISPONIBLE';
    },
    urlFirmada: async (archivoId) => {
      if (archivoDelTenant(archivoId)?.estado !== 'DISPONIBLE') return null;
      return {
        url: `https://almacen.test/${archivoId}`,
        expiraEn: new Date(reloj.now().getTime() + VIGENCIA_URL_MARCA_SEGUNDOS * MILISEGUNDOS_POR_SEGUNDO),
      };
    },
  };

  const dependencias: DependenciasCms = {
    unidadDeTrabajo,
    contexto,
    reloj,
    ids: { next: uuidV7 },
    publicador: new OutboxPublisher(unidadDeTrabajo, contexto, validador, { next: uuidV7 }),
    auditoria: {
      registrar: async (entrada) => {
        auditados.push(entrada);
      },
    },
    sitios: new RepositorioSitiosTypeOrm(unidadDeTrabajo, contexto),
    dominios: new RepositorioDominiosTypeOrm(unidadDeTrabajo, contexto),
    dominiosBase: { todos: async () => ({ ...dominiosBase }) },
    suscripciones: new SuscripcionesOrg(new SuscripcionRepositorioTypeOrm(unidadDeTrabajo, contexto)),
    nombresProductos: new NombresProductosSeg(unidadDeTrabajo),
    archivosMarca,
    lecturaPublica: new LecturaPublicaSql(dataSource),
    proveedorDominios: new ProveedorDominiosSimulado(),
    resolutorDns,
  };

  return {
    dataSource,
    dependencias,
    auditados,
    dominiosBase,
    archivos,
    en: (tenantId, trabajo) => contexto.run({ tenantId, actorId: ANA }, trabajo),
    tenant: (sufijo, suscripciones) => sembrarTenant(dataSource, sufijo, suscripciones),
    outbox: (tenantId) =>
      dataSource.query(
        'SELECT event_type, aggregate_id::text AS aggregate_id, payload FROM sync.outbox WHERE tenant_id = $1 ORDER BY occurred_at, event_id',
        [tenantId],
      ),
    avanzarReloj: (milisegundos) => {
      desfaseMs += milisegundos;
    },
    dns,
    dnsCaido,
    cerrar: async () => {
      await dataSource.destroy();
      await baseTemporal.drop();
    },
  };
}

async function sembrarTenant(dataSource: DataSource, sufijo: string, suscripciones: Record<string, string>): Promise<string> {
  const tenantId = `83000000-0000-7000-8000-${sufijo.padStart(12, '0')}`;
  await dataSource.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, $2, 'ACTIVO', 1)`, [tenantId, `cms-${sufijo}`]);
  for (const [productoCodigo, estado] of Object.entries(suscripciones)) {
    await dataSource.query(
      `INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version) VALUES (gen_random_uuid(), $1, $2, 'BASICO', $3, 1)`,
      [tenantId, productoCodigo, estado],
    );
  }
  return tenantId;
}
