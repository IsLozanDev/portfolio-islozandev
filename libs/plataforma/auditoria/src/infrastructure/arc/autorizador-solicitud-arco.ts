import type { TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { TypeOrmUnitOfWork } from '@vitrina/plataforma/kernel-infra';
import type { ResolverPermisos } from '@vitrina/plataforma/seguridad';
import type { PermisosDelActor } from '../../application/ports/permisos-del-actor.port.js';
import type { RepositorioSolicitudesArco } from '../../application/ports/solicitudes-arco.port.js';
import { ENTIDAD_SOLICITUD_ARCO } from '../../domain/arco/documento-identidad.js';
import { PERMISOS_AUD } from '../../domain/permisos-aud.js';
import { PermisosDelActorSeg } from '../seg/permisos-del-actor.seg.js';
import { RepositorioSolicitudesArcoTypeOrm } from '../typeorm/repositorio-solicitudes-arco.typeorm.js';

/**
 * Documento de identidad del titular en ARC (`AutorizadorEntidad` de archivos, por forma: aud no importa arc). Se sube
 * antes de registrar, con el id que genera el cliente: editar exige `plat.arco.registrar` y que la solicitud todavía
 * no exista. Leer (descargar) exige `plat.arco.atender`; ARC audita la descarga porque la categoría es sensible.
 */
export class AutorizadorSolicitudArco {
  readonly entidadTipo = ENTIDAD_SOLICITUD_ARCO;

  constructor(
    private readonly unidadDeTrabajo: UnitOfWork,
    private readonly solicitudes: Pick<RepositorioSolicitudesArco, 'porId'>,
    private readonly permisos: PermisosDelActor,
  ) {}

  puedeLeer(): Promise<boolean> {
    return this.permisos.tiene(PERMISOS_AUD.atenderArco);
  }

  async puedeEditar(solicitudId: string): Promise<boolean> {
    if (!(await this.permisos.tiene(PERMISOS_AUD.registrarArco))) return false;
    const existente = await this.unidadDeTrabajo.run(() => this.solicitudes.porId(solicitudId));
    return existente === null;
  }
}

/** Para `AUTORIZADORES_ENTIDAD` de ARC en `apps/api`. */
export function crearAutorizadorSolicitudArco(
  unidadDeTrabajo: TypeOrmUnitOfWork,
  contexto: TenantContext,
  resolverPermisos: Pick<ResolverPermisos, 'ejecutar'>,
): AutorizadorSolicitudArco {
  return new AutorizadorSolicitudArco(
    unidadDeTrabajo,
    new RepositorioSolicitudesArcoTypeOrm(unidadDeTrabajo, contexto),
    new PermisosDelActorSeg(contexto, resolverPermisos),
  );
}
