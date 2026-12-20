import { anclasDeBloques, type Bloque } from '../domain/bloques/bloque.js';
import { ENLACES_LEGALES, type DatosMarco, type EnlaceLegal, type EnlaceNavegacion, type MarcoSitio, type TipoEnlaceLegal } from '../domain/marco.js';
import type { Pagina } from '../domain/pagina.js';
import type { RepositorioPaginas } from './ports/repositorio-paginas.js';

const RUTA_PORTADA = '/';

/** Un enlace de la navegación listo para pintar: con la etiqueta resuelta y si el sitio publicado puede mostrarlo. */
export interface EnlaceNavegacionResuelto {
  pagina_id: string;
  ancla: string | null;
  etiqueta: string;
  ruta: string;
  /** `ruta` o `ruta#ancla`. */
  href: string;
  /** Falso si la página no está publicada o su versión publicada no tiene el ancla: no se muestra. */
  publicada: boolean;
}

export interface EnlaceLegalResuelto {
  pagina_id: string | null;
  url: string | null;
  href: string;
  /** Una dirección externa siempre se muestra; una página, solo publicada. */
  publicada: boolean;
}

/** El marco como lo pinta `cms-render`: los datos tal cual y los enlaces con su `href`. */
export interface MarcoResuelto extends Omit<DatosMarco, 'navegacion' | 'legales'> {
  navegacion: EnlaceNavegacionResuelto[];
  legales: Partial<Record<TipoEnlaceLegal, EnlaceLegalResuelto>>;
}

/** Solo lee las páginas si el marco enlaza alguna. */
export async function resolverMarcoDelSitio(paginas: RepositorioPaginas, sitioId: string, marco: MarcoSitio): Promise<MarcoResuelto> {
  const delSitio = marco.destinosEnlazados().length === 0 ? [] : await paginas.listarDelSitio(sitioId);
  return resolverMarco(marco, delSitio);
}

/** Un `pagina_id` que ya no existe (un borrador eliminado) se omite. */
export function resolverMarco(marco: MarcoSitio, paginas: readonly Pagina[]): MarcoResuelto {
  const porId = new Map(paginas.map((pagina) => [pagina.id, pagina]));
  const { navegacion = [], legales = {}, ...datos } = marco.datos;
  return {
    ...datos,
    navegacion: navegacion.flatMap((enlace) => {
      const pagina = porId.get(enlace.pagina_id);
      return pagina ? [enlaceNavegacionResuelto(enlace, pagina)] : [];
    }),
    legales: Object.fromEntries(
      ENLACES_LEGALES.flatMap((tipo) => {
        const enlace = legales[tipo];
        const resuelto = enlace && enlaceLegalResuelto(enlace, porId);
        return resuelto ? [[tipo, resuelto]] : [];
      }),
    ),
  };
}

/** La portada se sirve en `/`; las demás en `/<slug>`. */
export function rutaDePagina(pagina: Pagina): string {
  return pagina.esPortada ? RUTA_PORTADA : `/${pagina.slug}`;
}

/** Bloques del contenido actual: el borrador si lo hay, si no la versión publicada. */
export function bloquesActuales(pagina: Pagina): readonly Bloque[] {
  return (pagina.borrador ?? pagina.publicada)?.bloques ?? [];
}

export function anclasActuales(pagina: Pagina): string[] {
  return anclasDeBloques(bloquesActuales(pagina));
}

function enlaceNavegacionResuelto(enlace: EnlaceNavegacion, pagina: Pagina): EnlaceNavegacionResuelto {
  const ruta = rutaDePagina(pagina);
  const ancla = enlace.ancla ?? null;
  return {
    pagina_id: enlace.pagina_id,
    ancla,
    etiqueta: enlace.etiqueta ?? pagina.publicada?.titulo ?? pagina.titulo,
    ruta,
    href: ancla === null ? ruta : `${ruta}#${ancla}`,
    publicada: estaPublicada(pagina) && (ancla === null || anclasDeBloques(pagina.publicada?.bloques ?? []).includes(ancla)),
  };
}

function enlaceLegalResuelto(enlace: EnlaceLegal, porId: ReadonlyMap<string, Pagina>): EnlaceLegalResuelto | null {
  if ('url' in enlace) return { pagina_id: null, url: enlace.url, href: enlace.url, publicada: true };
  const pagina = porId.get(enlace.pagina_id);
  if (!pagina) return null;
  return { pagina_id: enlace.pagina_id, url: null, href: rutaDePagina(pagina), publicada: estaPublicada(pagina) };
}

function estaPublicada(pagina: Pagina): boolean {
  return pagina.estado === 'PUBLICADA';
}
