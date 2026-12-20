import { archivosDeBloques, type Bloque } from '../domain/bloques/bloque.js';
import type { EstadoPagina, Pagina, VersionPagina } from '../domain/pagina.js';
import type { DependenciasCms } from './dependencias-cms.js';
import type { UrlFirmada } from './ports/archivos-marca.js';

type DependenciasDetalle = Pick<DependenciasCms, 'archivosPagina' | 'tiposBloque'>;

interface ImagenFirmada extends UrlFirmada {
  archivoId: string;
}

/** Una fila de la lista de páginas del sitio. `titulo` es el de la versión de mayor número. */
export interface ResumenPagina {
  id: string;
  sitioId: string;
  slug: string;
  titulo: string;
  estado: EstadoPagina;
  esPortada: boolean;
  versionPublicada: number | null;
  publicadaEn: Date | null;
  tieneBorrador: boolean;
  actualizadoEn: Date;
  version: number;
}

export interface VistaVersionPagina {
  numero: number;
  titulo: string;
  bloques: Bloque[];
}

export interface ImagenPagina {
  archivoId: string;
  url: string;
}

/** La página para el editor: el borrador, la publicada y las URL firmadas de sus imágenes. */
export interface DetallePagina extends ResumenPagina {
  borrador: VistaVersionPagina | null;
  publicada: VistaVersionPagina | null;
  imagenes: ImagenPagina[];
  /** La primera en vencer de las URL firmadas; null sin imágenes. */
  urlsExpiranEn: Date | null;
}

export function resumenDe(pagina: Pagina): ResumenPagina {
  return {
    id: pagina.id,
    sitioId: pagina.sitioId,
    slug: pagina.slug,
    titulo: pagina.titulo,
    estado: pagina.estado,
    esPortada: pagina.esPortada,
    versionPublicada: pagina.versionPublicada,
    publicadaEn: pagina.publicadaEn,
    tieneBorrador: pagina.borrador !== null,
    actualizadoEn: pagina.actualizadoEn,
    version: pagina.version,
  };
}

/** Dentro de la transacción activa: firma las imágenes del borrador y de la publicada. Una que ya no se descarga se omite. */
export async function detalleDe(dependencias: DependenciasDetalle, pagina: Pagina): Promise<DetallePagina> {
  const vigentes = await firmarImagenes(dependencias, pagina);
  return {
    ...resumenDe(pagina),
    borrador: vistaVersion(pagina.borrador),
    publicada: vistaVersion(pagina.publicada),
    imagenes: vigentes.map(({ archivoId, url }) => ({ archivoId, url })),
    urlsExpiranEn: primeraEnVencer(vigentes),
  };
}

async function firmarImagenes(dependencias: DependenciasDetalle, pagina: Pagina): Promise<ImagenFirmada[]> {
  const bloques = [...(pagina.borrador?.bloques ?? []), ...(pagina.publicada?.bloques ?? [])];
  const archivoIds = [...new Set(archivosDeBloques(bloques, dependencias.tiposBloque))];
  const firmadas = await Promise.all(archivoIds.map(async (archivoId) => ({ archivoId, firmada: await dependencias.archivosPagina.urlFirmada(archivoId) })));
  return firmadas.flatMap(({ archivoId, firmada }) => (firmada ? [{ archivoId, ...firmada }] : []));
}

function primeraEnVencer(firmadas: readonly UrlFirmada[]): Date | null {
  if (firmadas.length === 0) return null;
  return new Date(Math.min(...firmadas.map((firmada) => firmada.expiraEn.getTime())));
}

function vistaVersion(version: VersionPagina | null): VistaVersionPagina | null {
  return version ? { numero: version.numero, titulo: version.titulo, bloques: version.bloques } : null;
}
