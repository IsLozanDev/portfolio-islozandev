import { SucursalFueraDeAlcanceError } from '@vitrina/plataforma/auditoria';
import type { Clock, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { AlcanceActor } from '@vitrina/plataforma/seguridad';
import type { FiltroMonitor } from '../../domain/monitor/filtro-monitor.js';
import type { AlcanceMonitor, FiltroMonitorResuelto, LecturaMonitor } from '../ports/lectura-monitor.js';

/** Lo que comparten los casos de uso del monitor (spec 57). */
export interface DependenciasMonitor {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  alcanceActor: AlcanceActor;
  lectura: LecturaMonitor;
}

/**
 * Patrón del 20b: con alcance TENANT para el permiso se ve todo el tenant; sin él, solo la sucursal de X-Sucursal-Id,
 * que PermisoGuard ya verificó.
 */
export async function alcanceDelActor(dependencias: DependenciasMonitor, permiso: string): Promise<AlcanceMonitor> {
  const { actorId, branchId } = dependencias.contexto.current();
  if (actorId && (await dependencias.alcanceActor.alcanzaTenant(actorId, permiso, dependencias.reloj.now()))) return {};
  if (!branchId) throw new SucursalFueraDeAlcanceError();
  return { sucursalForzada: branchId };
}

/** Agrega el alcance al filtro. Pedir otra sucursal sin alcance TENANT es 403. */
export async function resolverFiltro(dependencias: DependenciasMonitor, filtro: FiltroMonitor, permiso: string): Promise<FiltroMonitorResuelto> {
  const alcance = await alcanceDelActor(dependencias, permiso);
  if (alcance.sucursalForzada && filtro.sucursalId && filtro.sucursalId !== alcance.sucursalForzada) throw new SucursalFueraDeAlcanceError();
  return { ...filtro, ...alcance };
}
