import { validarBloques } from '../domain/bloques/bloque.js';
import { ConflictoVersionPaginaError, PaginaNoEncontradaError } from '../domain/errores.js';
import { Slug } from '../domain/slug.js';
import { actorDe, type DependenciasCms } from './dependencias-cms.js';
import { exigirImagenesDeLaPagina } from './imagenes-bloques.js';
import { detalleDe, type DetallePagina } from './vista-pagina.js';

export interface GuardarBorradorComando {
  titulo: string;
  slug: string;
  /** Sin tipar: se valida completo contra el registro de tipos antes de abrir la transacción. */
  bloques: unknown;
  /** La versión de la página que el cliente leyó (bloqueo optimista). */
  version: number;
}

/**
 * Guarda el borrador completo o no guarda nada. Sobre una página publicada sin borrador crea uno nuevo: el sitio
 * sigue mostrando la publicada. No se audita: solo los cambios que afectan al sitio público.
 */
export class GuardarBorrador {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(paginaId: string, comando: GuardarBorradorComando): Promise<DetallePagina> {
    const { unidadDeTrabajo, contexto, reloj, ids, paginas, tiposBloque, validadorContenido } = this.dependencias;
    const slug = Slug.crear(comando.slug);
    const bloques = validarBloques(comando.bloques, tiposBloque, validadorContenido);
    const actor = actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const pagina = await paginas.porId(paginaId);
      if (!pagina) throw new PaginaNoEncontradaError();
      if (pagina.version !== comando.version) throw new ConflictoVersionPaginaError();
      await exigirImagenesDeLaPagina(this.dependencias, pagina.id, bloques);

      pagina.guardarBorrador({ versionId: ids.next(), titulo: comando.titulo, slug, bloques, actor, ahora: reloj.now() });
      await paginas.actualizar(pagina, comando.version);
      return detalleDe(this.dependencias, pagina);
    });
  }
}
