import type { AuditoriaPort } from '@vitrina/plataforma/auditoria';
import type { Clock, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { AlcanceActor } from '@vitrina/plataforma/seguridad';
import { ReporteNoEncontradoError } from '../domain/errores.js';
import type { DefinicionReporte } from '../domain/definicion-reporte.js';
import type { MotorReportes } from './ports/motor-reportes.js';
import type { PermisosDelActor } from './ports/permisos-del-actor.js';
import type { LecturaDefinicionesReporte } from './ports/repositorio-definiciones.js';

/** Las mismas para listar, consultar y ejecutar. */
export interface DependenciasReportes {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  lectura: LecturaDefinicionesReporte;
  permisos: PermisosDelActor;
  alcanceActor: AlcanceActor;
  motor: MotorReportes;
  auditoria: AuditoriaPort;
}

/** Activo y con el permiso del reporte. Si no, 404: no revela qué reportes existen. Dentro de la UnitOfWork. */
export async function reporteVisible(dependencias: Pick<DependenciasReportes, 'lectura' | 'permisos'>, codigo: string): Promise<DefinicionReporte> {
  const definicion = await dependencias.lectura.activa(codigo);
  if (!definicion || !(await dependencias.permisos.tiene(definicion.permiso))) throw new ReporteNoEncontradoError();
  return definicion;
}
