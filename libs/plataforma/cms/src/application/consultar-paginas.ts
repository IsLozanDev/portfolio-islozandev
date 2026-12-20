import { PaginaNoEncontradaError, SitioNoEncontradoError } from '../domain/errores.js';
import type { DependenciasCms } from './dependencias-cms.js';
import { detalleDe, resumenDe, type DetallePagina, type ResumenPagina } from './vista-pagina.js';

type DependenciasConsulta = Pick<DependenciasCms, 'unidadDeTrabajo' | 'sitios' | 'paginas' | 'archivosPagina' | 'tiposBloque'>;

/** Páginas del tenant del contexto. Las de otro tenant no existen (TR-RNF-010). */
export class ConsultarPaginas {
  constructor(private readonly dependencias: DependenciasConsulta) {}

  /** Sin paginar: un sitio tiene como máximo 200 páginas. */
  listar(sitioId: string): Promise<ResumenPagina[]> {
    const { unidadDeTrabajo, sitios, paginas } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      if (!(await sitios.porId(sitioId))) throw new SitioNoEncontradoError();
      return (await paginas.listarDelSitio(sitioId)).map(resumenDe);
    });
  }

  obtener(paginaId: string): Promise<DetallePagina> {
    const { unidadDeTrabajo, paginas } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const pagina = await paginas.porId(paginaId);
      if (!pagina) throw new PaginaNoEncontradaError();
      return detalleDe(this.dependencias, pagina);
    });
  }
}
