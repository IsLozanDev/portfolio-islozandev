import type { AutorizadorEntidad } from '@vitrina/plataforma/archivos';
import type { TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { ENTIDAD_ARCHIVO_PAGINA } from '../../application/ports/archivos-pagina.js';
import type { PermisosDelActor } from '../../application/ports/permisos-del-actor.js';
import type { RepositorioPaginas } from '../../application/ports/repositorio-paginas.js';
import { PERMISOS_CMS } from '../../domain/permisos-cms.js';

/**
 * Imágenes de una página en ARC: la página debe ser del tenant del contexto. Leer exige `plat.pagina.consultar` y
 * editar `plat.pagina.editar`. Sin usuario no deja leer ni editar: la lectura pública de imágenes llega con el 85.
 */
export class AutorizadorPaginaArc implements AutorizadorEntidad {
  readonly entidadTipo = ENTIDAD_ARCHIVO_PAGINA;

  constructor(
    private readonly unidadDeTrabajo: UnitOfWork,
    private readonly contexto: TenantContext,
    private readonly paginas: Pick<RepositorioPaginas, 'porId'>,
    private readonly permisos: PermisosDelActor,
  ) {}

  puedeLeer(paginaId: string): Promise<boolean> {
    return this.autorizar(paginaId, PERMISOS_CMS.consultarPaginas);
  }

  puedeEditar(paginaId: string): Promise<boolean> {
    return this.autorizar(paginaId, PERMISOS_CMS.editarPaginas);
  }

  private async autorizar(paginaId: string, permiso: string): Promise<boolean> {
    if (!this.contexto.current().actorId) return false;
    const pagina = await this.unidadDeTrabajo.run(() => this.paginas.porId(paginaId));
    return pagina !== null && (await this.permisos.tiene(permiso));
  }
}
