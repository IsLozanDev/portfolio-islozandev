import { ConflictoVersionPaginaError, PaginaNoEncontradaError } from '../domain/errores.js';
import { VERSIONES_ARCHIVADAS_MAXIMAS } from '../domain/limites-pagina.js';
import type { Autoria, Pagina } from '../domain/pagina.js';
import { ACCIONES_CMS, actorDe, ENTIDAD_AUDITADA_PAGINA, publicarEventos, type DependenciasCms } from './dependencias-cms.js';
import { detalleDe, type DetallePagina } from './vista-pagina.js';

/** Lo que queda en auditoría de un cambio aplicado. */
interface CambioAuditado {
  accion: string;
  antes: Record<string, unknown>;
  despues: Record<string, unknown>;
}

/**
 * Publicar, despublicar y marcar portada: cambian el sitio público, así que publican su evento por outbox y se auditan
 * en la misma transacción. Repetidos responden igual, sin evento ni auditoría (TR-RNF-008).
 */
abstract class CambioDePublicacion {
  constructor(protected readonly dependencias: DependenciasCms) {}

  /** `version`: la de la página que el cliente leyó (bloqueo optimista). */
  async ejecutar(paginaId: string, version: number): Promise<DetallePagina> {
    const { unidadDeTrabajo, contexto, reloj, publicador, auditoria } = this.dependencias;
    const autoria: Autoria = { actor: actorDe(contexto), ahora: reloj.now() };

    return unidadDeTrabajo.run(async () => {
      const pagina = await this.dependencias.paginas.porId(paginaId);
      if (!pagina) throw new PaginaNoEncontradaError();
      if (pagina.version !== version) throw new ConflictoVersionPaginaError();
      const cambio = await this.aplicar(pagina, autoria);
      if (cambio) {
        await publicarEventos(publicador, pagina);
        await auditoria.registrar({ ...cambio, entidadTipo: ENTIDAD_AUDITADA_PAGINA, entidadId: pagina.id });
      }
      return detalleDe(this.dependencias, pagina);
    });
  }

  /** Aplica el cambio y lo guarda. `null` si no hubo cambio. */
  protected abstract aplicar(pagina: Pagina, autoria: Autoria): Promise<CambioAuditado | null>;
}

/** Congela el borrador como publicado, archiva el anterior y poda las archivadas que pasan de 20. */
export class PublicarPagina extends CambioDePublicacion {
  protected async aplicar(pagina: Pagina, autoria: Autoria): Promise<CambioAuditado | null> {
    const versionLeida = pagina.version;
    const estadoAnterior = pagina.estado;
    if (!pagina.publicar(autoria)) return null;
    await this.dependencias.paginas.actualizar(pagina, versionLeida);
    if (pagina.versionArchivada) await this.dependencias.paginas.podarArchivadas(pagina.id, VERSIONES_ARCHIVADAS_MAXIMAS);
    return {
      accion: ACCIONES_CMS.publicarPagina,
      antes: { estado: estadoAnterior },
      despues: { slug: pagina.slug, estado: pagina.estado, version_publicada: pagina.versionPublicada },
    };
  }
}

/** Deja la página `DESPUBLICADA` y conserva su versión. La portada no se despublica. */
export class DespublicarPagina extends CambioDePublicacion {
  protected async aplicar(pagina: Pagina, autoria: Autoria): Promise<CambioAuditado | null> {
    const versionLeida = pagina.version;
    if (!pagina.despublicar(autoria)) return null;
    await this.dependencias.paginas.actualizar(pagina, versionLeida);
    return { accion: ACCIONES_CMS.despublicarPagina, antes: { estado: 'PUBLICADA' }, despues: { slug: pagina.slug, estado: pagina.estado } };
  }
}

/** Marca una página publicada como portada y le quita la marca a la anterior, en la misma transacción. */
export class MarcarPortada extends CambioDePublicacion {
  protected async aplicar(pagina: Pagina, autoria: Autoria): Promise<CambioAuditado | null> {
    const { paginas } = this.dependencias;
    const encontrada = await paginas.portadaDelSitio(pagina.sitioId);
    const anterior = encontrada?.id === pagina.id ? null : encontrada;
    const versionLeida = pagina.version;
    if (!pagina.marcarPortada(anterior ? { id: anterior.id, slug: anterior.slug } : null, autoria)) return null;

    if (anterior) {
      const versionAnterior = anterior.version;
      anterior.quitarPortada(autoria);
      // Primero la anterior: el índice único de portada por sitio no admite dos a la vez.
      await paginas.actualizar(anterior, versionAnterior);
    }
    await paginas.actualizar(pagina, versionLeida);
    return {
      accion: ACCIONES_CMS.marcarPortada,
      antes: { portada_anterior_id: anterior?.id ?? null },
      despues: { sitio_id: pagina.sitioId, slug: pagina.slug, es_portada: true },
    };
  }
}
