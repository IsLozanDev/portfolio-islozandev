import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { ResolverPermisos } from '@vitrina/plataforma/seguridad';
import { PermisosDelActorSeg } from '../seg/permisos-del-actor.seg.js';
import { RepositorioPaginasTypeOrm } from '../typeorm/paginas.repositorio.js';
import { AutorizadorPaginaArc } from './autorizador-pagina.arc.js';

/** Para `AUTORIZADORES_ENTIDAD` de ARC en `apps/api`. */
export function crearAutorizadorPagina(unidadDeTrabajo: TypeOrmUnitOfWork, contexto: TenantContext, resolverPermisos: ResolverPermisos): AutorizadorPaginaArc {
  return new AutorizadorPaginaArc(unidadDeTrabajo, contexto, new RepositorioPaginasTypeOrm(unidadDeTrabajo, contexto), new PermisosDelActorSeg(contexto, resolverPermisos));
}
