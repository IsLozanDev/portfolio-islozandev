import { LimitePaginasError, SitioNoEncontradoError } from '../domain/errores.js';
import { PAGINAS_MAXIMAS_POR_SITIO } from '../domain/limites-pagina.js';
import { Pagina } from '../domain/pagina.js';
import type { Sitio } from '../domain/sitio.js';
import { Slug } from '../domain/slug.js';
import { ACCIONES_CMS, actorDe, ENTIDAD_AUDITADA_PAGINA, type DependenciasCms } from './dependencias-cms.js';
import { detalleDe, type DetallePagina } from './vista-pagina.js';

export interface CrearPaginaComando {
  titulo: string;
  slug: string;
}

/** TR-RF-120: crea una página en borrador con la versión 1 sin bloques. La primera del sitio nace portada. */
export class CrearPagina {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(sitioId: string, comando: CrearPaginaComando): Promise<DetallePagina> {
    const { unidadDeTrabajo, contexto, reloj, ids, paginas, auditoria } = this.dependencias;
    const slug = Slug.crear(comando.slug);
    const actor = actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const sitio = await this.sitioActivo(sitioId);
      const paginasDelSitio = await paginas.contarDelSitio(sitio.id);
      if (paginasDelSitio >= PAGINAS_MAXIMAS_POR_SITIO) throw new LimitePaginasError(PAGINAS_MAXIMAS_POR_SITIO);

      const pagina = Pagina.crear({
        id: ids.next(),
        versionId: ids.next(),
        tenantId: sitio.tenantId,
        sitioId: sitio.id,
        productoCodigo: sitio.productoCodigo,
        slug,
        titulo: comando.titulo,
        esPortada: paginasDelSitio === 0,
        actor,
        ahora: reloj.now(),
      });
      await paginas.insertar(pagina);
      await auditoria.registrar({
        accion: ACCIONES_CMS.crearPagina,
        entidadTipo: ENTIDAD_AUDITADA_PAGINA,
        entidadId: pagina.id,
        despues: { sitio_id: sitio.id, slug: pagina.slug, titulo: pagina.titulo, es_portada: pagina.esPortada },
      });
      return detalleDe(this.dependencias, pagina);
    });
  }

  private async sitioActivo(sitioId: string): Promise<Sitio> {
    const sitio = await this.dependencias.sitios.porId(sitioId);
    if (!sitio?.activo) throw new SitioNoEncontradoError();
    return sitio;
  }
}
