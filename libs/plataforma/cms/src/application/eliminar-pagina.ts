import { PaginaNoEncontradaError } from '../domain/errores.js';
import { ACCIONES_CMS, ENTIDAD_AUDITADA_PAGINA, type DependenciasCms } from './dependencias-cms.js';

/** Elimina una página nunca publicada que no es la portada, con sus versiones. Las publicadas se despublican. */
export class EliminarPagina {
  constructor(private readonly dependencias: DependenciasCms) {}

  ejecutar(paginaId: string): Promise<void> {
    const { unidadDeTrabajo, paginas, auditoria } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const pagina = await paginas.porId(paginaId);
      if (!pagina) throw new PaginaNoEncontradaError();
      pagina.exigirQuePuedaEliminarse();
      await paginas.eliminar(pagina);
      await auditoria.registrar({
        accion: ACCIONES_CMS.eliminarPagina,
        entidadTipo: ENTIDAD_AUDITADA_PAGINA,
        entidadId: pagina.id,
        antes: { sitio_id: pagina.sitioId, slug: pagina.slug, titulo: pagina.titulo },
      });
    });
  }
}
