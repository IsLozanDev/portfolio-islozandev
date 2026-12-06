import type { AutorizadorEntidad } from '@vitrina/plataforma/archivos';
import type { TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { ENTIDAD_ARCHIVO_SITIO } from '../../application/ports/archivos-marca.js';
import type { PermisosDelActor } from '../../application/ports/permisos-del-actor.js';
import type { RepositorioSitios } from '../../application/ports/repositorio-sitios.js';
import type { Sitio } from '../../domain/sitio.js';
import { PERMISOS_CMS } from '../../domain/permisos-cms.js';

/**
 * Logo y favicon de un sitio en ARC: el sitio debe ser del tenant del contexto. Con usuario, leer exige
 * `plat.sitio.consultar` y editar `plat.sitio.configurar`. Sin usuario solo lee la ruta pública, que firma el logo y
 * el favicon vigentes de un sitio activo: las rutas HTTP de ARC siempre llevan usuario (decisión del spec 83).
 */
export class AutorizadorSitioArc implements AutorizadorEntidad {
  readonly entidadTipo = ENTIDAD_ARCHIVO_SITIO;

  constructor(
    private readonly unidadDeTrabajo: UnitOfWork,
    private readonly contexto: TenantContext,
    private readonly sitios: Pick<RepositorioSitios, 'porId'>,
    private readonly permisos: PermisosDelActor,
  ) {}

  async puedeLeer(sitioId: string): Promise<boolean> {
    const sitio = await this.sitioDelTenant(sitioId);
    if (!sitio) return false;
    if (!this.hayUsuario()) return sitio.activo;
    return this.permisos.tiene(PERMISOS_CMS.consultar);
  }

  async puedeEditar(sitioId: string): Promise<boolean> {
    if (!this.hayUsuario()) return false;
    const sitio = await this.sitioDelTenant(sitioId);
    return sitio !== null && (await this.permisos.tiene(PERMISOS_CMS.configurar));
  }

  private sitioDelTenant(sitioId: string): Promise<Sitio | null> {
    return this.unidadDeTrabajo.run(() => this.sitios.porId(sitioId));
  }

  private hayUsuario(): boolean {
    return Boolean(this.contexto.current().actorId);
  }
}
