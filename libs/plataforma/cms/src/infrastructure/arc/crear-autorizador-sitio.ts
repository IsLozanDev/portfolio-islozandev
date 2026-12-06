import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { ResolverPermisos } from '@vitrina/plataforma/seguridad';
import { PermisosDelActorSeg } from '../seg/permisos-del-actor.seg.js';
import { RepositorioSitiosTypeOrm } from '../typeorm/sitios.repositorio.js';
import { AutorizadorSitioArc } from './autorizador-sitio.arc.js';

/** Para `AUTORIZADORES_ENTIDAD` de ARC en `apps/api`. */
export function crearAutorizadorSitio(unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, resolverPermisos: ResolverPermisos): AutorizadorSitioArc {
  return new AutorizadorSitioArc(unidadDeTrabajo, contexto, new RepositorioSitiosTypeOrm(unidadDeTrabajo, contexto), new PermisosDelActorSeg(contexto, resolverPermisos));
}
