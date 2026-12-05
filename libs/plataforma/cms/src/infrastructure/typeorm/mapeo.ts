import { Dominio } from '../../domain/dominio.js';
import { Marca } from '../../domain/marca.js';
import { Sitio } from '../../domain/sitio.js';
import type { FilaDominio, FilaSitio } from './entidades.js';

export function sitioDesdeFila(fila: FilaSitio): Sitio {
  return Sitio.reconstituir(fila.id, fila.version, {
    tenantId: fila.tenantId,
    productoCodigo: fila.productoCodigo,
    subdominio: fila.subdominio,
    idioma: fila.idioma,
    marca: Marca.crear({
      logoArchivoId: fila.logoArchivoId,
      faviconArchivoId: fila.faviconArchivoId,
      colorPrimario: fila.colorPrimario,
      colorSecundario: fila.colorSecundario,
      tipografia: fila.tipografia,
    }),
    activo: fila.activo,
    creadoEn: fila.creadoEn,
    creadoPor: fila.creadoPor,
    actualizadoEn: fila.actualizadoEn,
    actualizadoPor: fila.actualizadoPor,
  });
}

export function filaDesdeSitio(sitio: Sitio): FilaSitio {
  return {
    id: sitio.id,
    tenantId: sitio.tenantId,
    productoCodigo: sitio.productoCodigo,
    subdominio: sitio.subdominio,
    idioma: sitio.idioma,
    ...columnasDeMarca(sitio.marca),
    activo: sitio.activo,
    version: sitio.version,
    creadoEn: sitio.creadoEn,
    creadoPor: sitio.creadoPor,
    actualizadoEn: sitio.actualizadoEn,
    actualizadoPor: sitio.actualizadoPor,
  };
}

/** Lo que cambia de un sitio existente: la marca y quién la tocó. */
export function cambiosDeSitio(sitio: Sitio): Partial<FilaSitio> {
  return { ...columnasDeMarca(sitio.marca), version: sitio.version, actualizadoEn: sitio.actualizadoEn, actualizadoPor: sitio.actualizadoPor };
}

/** `productoCodigo` no está en `cms.dominio`: llega del sitio. */
export function dominioDesdeFila(fila: FilaDominio, productoCodigo: string): Dominio {
  return Dominio.reconstituir(fila.id, fila.version, {
    tenantId: fila.tenantId,
    sitioId: fila.sitioId,
    productoCodigo,
    host: fila.host,
    tipo: fila.tipo,
    estado: fila.estado,
    registrosDns: fila.registrosDns,
    verificacionDesde: fila.verificacionDesde,
    ultimaVerificacionEn: fila.ultimaVerificacionEn,
    verificadoEn: fila.verificadoEn,
    activadoEn: fila.activadoEn,
    ultimoError: fila.ultimoError,
    creadoEn: fila.creadoEn,
    actualizadoEn: fila.actualizadoEn,
  });
}

export function filaDesdeDominio(dominio: Dominio): FilaDominio {
  return {
    id: dominio.id,
    tenantId: dominio.tenantId,
    sitioId: dominio.sitioId,
    host: dominio.host,
    tipo: dominio.tipo,
    ...cambiosDeDominio(dominio),
    creadoEn: dominio.creadoEn,
  };
}

export function cambiosDeDominio(dominio: Dominio): Omit<FilaDominio, 'id' | 'tenantId' | 'sitioId' | 'host' | 'tipo' | 'creadoEn'> {
  return {
    estado: dominio.estado,
    registrosDns: dominio.registrosDns.map((registro) => ({ ...registro })),
    verificacionDesde: dominio.verificacionDesde,
    ultimaVerificacionEn: dominio.ultimaVerificacionEn,
    verificadoEn: dominio.verificadoEn,
    activadoEn: dominio.activadoEn,
    ultimoError: dominio.ultimoError,
    version: dominio.version,
    actualizadoEn: dominio.actualizadoEn,
  };
}

function columnasDeMarca(marca: Marca): Pick<FilaSitio, 'logoArchivoId' | 'faviconArchivoId' | 'colorPrimario' | 'colorSecundario' | 'tipografia'> {
  return {
    logoArchivoId: marca.logoArchivoId,
    faviconArchivoId: marca.faviconArchivoId,
    colorPrimario: marca.colorPrimario,
    colorSecundario: marca.colorSecundario,
    tipografia: marca.tipografia,
  };
}
