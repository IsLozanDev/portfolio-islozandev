import { PaginaNoEncontradaError } from '../domain/errores.js';
import { actorDe, type DependenciasCms } from './dependencias-cms.js';
import { detalleDe, type DetallePagina } from './vista-pagina.js';

/** Borra el borrador de una página publicada; la publicada no cambia. En una nunca publicada se elimina la página. */
export class DescartarBorrador {
  constructor(private readonly dependencias: DependenciasCms) {}

  async ejecutar(paginaId: string): Promise<DetallePagina> {
    const { unidadDeTrabajo, contexto, reloj, paginas } = this.dependencias;
    const actor = actorDe(contexto);

    return unidadDeTrabajo.run(async () => {
      const pagina = await paginas.porId(paginaId);
      if (!pagina) throw new PaginaNoEncontradaError();
      const versionLeida = pagina.version;
      pagina.descartarBorrador({ actor, ahora: reloj.now() });
      await paginas.actualizar(pagina, versionLeida);
      return detalleDe(this.dependencias, pagina);
    });
  }
}
