import { DataSource } from 'typeorm';
import type { EntradaAuditoria } from '@vitrina/plataforma/auditoria';
import { AlsTenantContext, SystemClock, TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { DependenciasReportes } from '../../src/application/dependencias-reportes.js';
import { RegistrarDefinicionesReporte } from '../../src/application/registrar-definiciones-reporte.js';
import { DefinicionesReporteRepositorioTypeOrm } from '../../src/infrastructure/typeorm/definiciones.repositorio.js';
import { ENTIDADES_REP } from '../../src/infrastructure/typeorm/entidades.js';
import { InspectorVistasSql } from '../../src/infrastructure/typeorm/inspector-vistas.sql.js';
import { LecturaDefinicionesReporteTypeOrm } from '../../src/infrastructure/typeorm/lectura-definiciones.typeorm.js';
import { MotorReportesTypeOrm } from '../../src/infrastructure/typeorm/motor-reportes.typeorm.js';
import { createTempDb, type TempDb } from './temp-db.js';

/** Una sucursal con sus comprobantes; los ids son fijos para leer los fallos con facilidad. */
export interface Sucursal {
  tenantId: string;
  empresaId: string;
  emisorId: string;
  sucursalId: string;
}

export const ANA = '80000000-0000-7000-8000-000000000f01';

/** Base temporal con db/ aplicado y los casos de uso de rep sobre TypeORM real. Seg y aud son dobles. */
export interface EntornoReportes {
  dataSource: DataSource;
  registrar: RegistrarDefinicionesReporte;
  dependencias: DependenciasReportes;
  /** Lo que el doble de seg responde: permisos del actor y si alcanza el tenant. */
  actor: { permisos: Set<string>; alcanzaTenant: boolean };
  auditados: EntradaAuditoria[];
  en<T>(tenantId: string, sucursalId: string, trabajo: () => Promise<T>): Promise<T>;
  sucursal(sufijo: string, tenantId?: string): Promise<Sucursal>;
  comprobantes(sucursal: Sucursal, datos: { cantidad: number; desde?: number; fecha: string; moneda?: string; total?: string; serie?: string }): Promise<void>;
  cerrar(): Promise<void>;
}

export async function crearEntornoReportes(): Promise<EntornoReportes> {
  const baseTemporal: TempDb = await createTempDb();
  const dataSource = new DataSource({ type: 'postgres', url: baseTemporal.url, entities: ENTIDADES_REP });
  await dataSource.initialize();
  const contexto = new AlsTenantContext();
  const unidadDeTrabajo = new TypeOrmUnitOfWork(dataSource, contexto);
  const actor = { permisos: new Set<string>(), alcanzaTenant: false };
  const auditados: EntradaAuditoria[] = [];

  const dependencias: DependenciasReportes = {
    unidadDeTrabajo,
    contexto,
    reloj: new SystemClock(),
    lectura: new LecturaDefinicionesReporteTypeOrm(unidadDeTrabajo),
    permisos: { tiene: async (permiso) => actor.permisos.has(permiso) },
    alcanceActor: { cubre: async () => true, alcanzaTenant: async () => actor.alcanzaTenant },
    motor: new MotorReportesTypeOrm(unidadDeTrabajo),
    auditoria: {
      registrar: async (entrada) => {
        auditados.push(entrada);
      },
      registrarAccesoSensible: async () => undefined,
    },
  };

  return {
    dataSource,
    registrar: new RegistrarDefinicionesReporte(new DefinicionesReporteRepositorioTypeOrm(dataSource), new InspectorVistasSql(dataSource)),
    dependencias,
    actor,
    auditados,
    en: (tenantId, sucursalId, trabajo) => contexto.run({ tenantId, branchId: sucursalId, actorId: ANA }, trabajo),
    sucursal: (sufijo, tenantId) => sembrarSucursal(dataSource, sufijo, tenantId),
    comprobantes: (sucursal, datos) => sembrarComprobantes(dataSource, sucursal, datos),
    cerrar: async () => {
      await dataSource.destroy();
      await baseTemporal.drop();
    },
  };
}

const RUC_POR_DEFECTO = '20601234561';

/** Un tenant nuevo (o uno existente) con empresa, emisor SIMULADO y una sucursal. */
async function sembrarSucursal(dataSource: DataSource, sufijo: string, tenantExistente?: string): Promise<Sucursal> {
  const id = (prefijo: string) => `80000000-0000-7000-8000-${prefijo}${sufijo.padStart(12 - prefijo.length, '0')}`;
  const sucursalId = id('5');
  if (tenantExistente) {
    const [empresa] = await dataSource.query('SELECT e.id AS "empresaId", f.id AS "emisorId" FROM org.empresa e JOIN fe.emisor f ON f.empresa_id = e.id WHERE e.tenant_id = $1', [tenantExistente]);
    await dataSource.query(
      `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
       VALUES ($1, $2, $3, $4, $4, $5, false, 1)`,
      [sucursalId, tenantExistente, empresa.empresaId, `S${sufijo}`, sufijo.padStart(4, '0')],
    );
    return { tenantId: tenantExistente, empresaId: empresa.empresaId, emisorId: empresa.emisorId, sucursalId };
  }
  const sucursal = { tenantId: id('a'), empresaId: id('e'), emisorId: id('c'), sucursalId };
  await dataSource.query(`INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES ($1, $2, $2, 'ACTIVO', 1)`, [sucursal.tenantId, `rep-${sufijo}`]);
  await dataSource.query('INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES ($1, $2, $3, $4, 1)', [
    sucursal.empresaId,
    sucursal.tenantId,
    RUC_POR_DEFECTO,
    `REP ${sufijo} SAC`,
  ]);
  await dataSource.query(
    `INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
     VALUES ($1, $2, $3, 'PRI', 'Principal', '0000', true, 1)`,
    [sucursalId, sucursal.tenantId, sucursal.empresaId],
  );
  await dataSource.query(
    `INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES ($1, $2, $3, 'SIMULADO', $4, 'CONFIGURADO')`,
    [sucursal.emisorId, sucursal.tenantId, sucursal.empresaId, ANA],
  );
  return sucursal;
}

/** Facturas F001 numeradas desde `desde`, todas con el mismo total; el IGV es el 18 % del gravado. */
async function sembrarComprobantes(
  dataSource: DataSource,
  sucursal: Sucursal,
  { cantidad, desde = 1, fecha, moneda = 'PEN', total = '118.00', serie = 'F001' }: { cantidad: number; desde?: number; fecha: string; moneda?: string; total?: string; serie?: string },
): Promise<void> {
  await dataSource.query(
    `INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                                 adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                                 total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
     SELECT gen_random_uuid(), $1, $2, $3, $4, '01', $9, n, $5, $6, 'CONTADO', 'RUC', '20512345678', 'CLIENTE SAC', 'GENERAL', 0.18,
            round($7::numeric / 1.18, 2), 0, 0, $7::numeric - round($7::numeric / 1.18, 2), $7::numeric, 'PENDIENTE_ENVIO',
            gen_random_uuid(), repeat('a', 64)
       FROM generate_series($8::int, $8::int + $10::int - 1) n`,
    [sucursal.tenantId, sucursal.empresaId, sucursal.sucursalId, sucursal.emisorId, fecha, moneda, total, desde, serie, cantidad],
  );
}
