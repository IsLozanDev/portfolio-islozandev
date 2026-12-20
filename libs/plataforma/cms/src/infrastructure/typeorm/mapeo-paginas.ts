import type { Bloque } from '../../domain/bloques/bloque.js';
import { Pagina, type VersionPagina } from '../../domain/pagina.js';
import type { FilaPagina, FilaVersionPagina } from './entidades-paginas.js';

/** Lo que la fila de la página no tiene: sale de sus versiones y de su sitio. */
export interface ComplementoPagina {
  productoCodigo: string;
  ultimoNumeroVersion: number;
  borrador: FilaVersionPagina | null;
  publicada: FilaVersionPagina | null;
}

export function paginaDesdeFila(fila: FilaPagina, complemento: ComplementoPagina): Pagina {
  return Pagina.reconstituir(fila.id, fila.version, {
    tenantId: fila.tenantId,
    sitioId: fila.sitioId,
    productoCodigo: complemento.productoCodigo,
    slug: fila.slug,
    estado: fila.estado,
    esPortada: fila.esPortada,
    versionPublicada: fila.versionPublicada,
    primeraPublicacionEn: fila.primeraPublicacionEn,
    publicadaEn: fila.publicadaEn,
    ultimoNumeroVersion: complemento.ultimoNumeroVersion,
    borrador: complemento.borrador ? versionDesdeFila(complemento.borrador) : null,
    publicada: complemento.publicada ? versionDesdeFila(complemento.publicada) : null,
    creadoEn: fila.creadoEn,
    creadoPor: fila.creadoPor,
    actualizadoEn: fila.actualizadoEn,
    actualizadoPor: fila.actualizadoPor,
  });
}

export function filaDesdePagina(pagina: Pagina): FilaPagina {
  return {
    id: pagina.id,
    tenantId: pagina.tenantId,
    sitioId: pagina.sitioId,
    ...cambiosDePagina(pagina),
    creadoEn: pagina.creadoEn,
    creadoPor: pagina.creadoPor,
  };
}

export function cambiosDePagina(pagina: Pagina): Omit<FilaPagina, 'id' | 'tenantId' | 'sitioId' | 'creadoEn' | 'creadoPor'> {
  return {
    slug: pagina.slug,
    estado: pagina.estado,
    esPortada: pagina.esPortada,
    versionPublicada: pagina.versionPublicada,
    primeraPublicacionEn: pagina.primeraPublicacionEn,
    publicadaEn: pagina.publicadaEn,
    version: pagina.version,
    actualizadoEn: pagina.actualizadoEn,
    actualizadoPor: pagina.actualizadoPor,
  };
}

export function filaDesdeVersion(pagina: Pagina, version: VersionPagina): FilaVersionPagina {
  return {
    id: version.id,
    tenantId: pagina.tenantId,
    paginaId: pagina.id,
    numero: version.numero,
    estado: version.estado,
    titulo: version.titulo,
    bloques: version.bloques,
    creadoEn: version.creadoEn,
    creadoPor: version.creadoPor,
    actualizadoEn: version.actualizadoEn,
    actualizadoPor: version.actualizadoPor,
    publicadaEn: version.publicadaEn,
    publicadaPor: version.publicadaPor,
  };
}

function versionDesdeFila(fila: FilaVersionPagina): VersionPagina {
  return {
    id: fila.id,
    numero: fila.numero,
    estado: fila.estado,
    titulo: fila.titulo,
    bloques: fila.bloques as Bloque[],
    creadoEn: fila.creadoEn,
    creadoPor: fila.creadoPor,
    actualizadoEn: fila.actualizadoEn,
    actualizadoPor: fila.actualizadoPor,
    publicadaEn: fila.publicadaEn,
    publicadaPor: fila.publicadaPor,
  };
}
