import type { TenantContext } from '@vitrina/plataforma/kernel';
import type { ResolverPermisos } from '@vitrina/plataforma/seguridad';
import type { PermisosDelActor } from '../../application/ports/permisos-del-actor.port.js';

/** Sobre ResolverPermisos de seg (con su caché): el actor, el tenant y la sucursal activa salen del contexto. */
export class PermisosDelActorSeg implements PermisosDelActor {
  constructor(
    private readonly contexto: TenantContext,
    private readonly resolver: Pick<ResolverPermisos, 'ejecutar'>,
  ) {}

  async tiene(permiso: string): Promise<boolean> {
    const { tenantId, branchId, actorId } = this.contexto.current();
    if (!actorId || !branchId) return false;
    const { permisos } = await this.resolver.ejecutar({ usuarioId: actorId, tenantId, sucursalId: branchId });
    return permisos.includes(permiso);
  }
}
