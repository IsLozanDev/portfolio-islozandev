import type { Bloque } from '../domain/bloques/bloque.js';
import { SitioNoEncontradoError } from '../domain/errores.js';
import type { EstadoPagina, Pagina } from '../domain/pagina.js';
import type { DependenciasCms } from './dependencias-cms.js';
import { bloquesActuales } from './resolver-marco.js';

export interface AnclaEnlazable {
  ancla: string;
  tipo: string;
  /** El título del bloque si lo tiene. */
  titulo: string | null;
}

export interface PaginaEnlazable {
  id: string;
  titulo: string;
  slug: string;
  estado: EstadoPagina;
  anclas: AnclaEnlazable[];
}

type DependenciasEnlazables = Pick<DependenciasCms, 'unidadDeTrabajo' | 'sitios' | 'paginas'>;

/** Para los selectores de «Cabecera y pie» (84d): con `plat.sitio.consultar`, sin exigir permiso sobre páginas. */
export class ConsultarPaginasEnlazables {
  constructor(private readonly dependencias: DependenciasEnlazables) {}

  ejecutar(sitioId: string): Promise<PaginaEnlazable[]> {
    const { unidadDeTrabajo, sitios, paginas } = this.dependencias;
    return unidadDeTrabajo.run(async () => {
      const sitio = await sitios.porId(sitioId);
      if (!sitio) throw new SitioNoEncontradoError();
      return (await paginas.listarDelSitio(sitioId)).map(paginaEnlazable);
    });
  }
}

/** Las anclas salen del contenido actual: el borrador si lo hay. */
function paginaEnlazable(pagina: Pagina): PaginaEnlazable {
  return {
    id: pagina.id,
    titulo: pagina.titulo,
    slug: pagina.slug,
    estado: pagina.estado,
    anclas: bloquesActuales(pagina).flatMap(anclaEnlazable),
  };
}

function anclaEnlazable(bloque: Bloque): AnclaEnlazable[] {
  if (bloque.ancla === undefined) return [];
  return [{ ancla: bloque.ancla, tipo: bloque.tipo, titulo: tituloDe(bloque) }];
}

function tituloDe(bloque: Bloque): string | null {
  const titulo = bloque.contenido['titulo'];
  return typeof titulo === 'string' && titulo.length > 0 ? titulo : null;
}
