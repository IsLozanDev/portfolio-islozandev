import type { BloquePagina, ImagenesPagina, MarcaRender, MarcoResuelto } from '@vitrina/plataforma/cms-render';
import type { EstadoPagina } from './estado-pagina';

export interface PaginaResumen {
  id: string;
  slug: string;
  titulo: string;
  estado: EstadoPagina;
  esPortada: boolean;
  /** Número de la versión publicada; `null` si nunca se publicó. */
  versionPublicada: number | null;
  /** Instantes ISO. */
  publicadaEn: string | null;
  tieneBorrador: boolean;
  actualizadoEn: string;
  version: number;
}

export interface VersionPagina {
  numero: number;
  titulo: string;
  bloques: BloquePagina[];
}

export interface PaginaDetalle extends PaginaResumen {
  borrador: VersionPagina | null;
  publicada: VersionPagina | null;
  imagenes: ImagenesPagina;
  /** Instante ISO en que vencen las URL firmadas de `imagenes`; `null` sin imágenes. */
  urlsExpiranEn: string | null;
}

export interface SitioDePaginas {
  id: string;
  productoCodigo: string;
  productoNombre: string;
  host: string;
  marca: MarcaRender;
  /** Cabecera y pie del sitio, para la vista previa del editor (84d). */
  marco: MarcoResuelto;
}

export interface TipoBloque {
  codigo: string;
  nombre: string;
  dinamico: boolean;
  esquema: EsquemaBloque;
}

/** Esquema JSON de primer nivel de un tipo de bloque, como lo publica `GET /v1/cms/tipos-bloque`. */
export interface EsquemaBloque {
  type?: string;
  properties?: Record<string, PropiedadEsquema>;
  required?: string[];
}

export interface PropiedadEsquema {
  type?: string;
  title?: string;
  enum?: readonly (string | number)[];
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
}

export interface ResumenPaginaRespuesta {
  id: string;
  slug: string;
  titulo: string;
  estado: EstadoPagina;
  es_portada: boolean;
  version_publicada: number | null;
  publicada_en: string | null;
  tiene_borrador: boolean;
  actualizado_en: string;
  version: number;
}

export interface DetallePaginaRespuesta extends ResumenPaginaRespuesta {
  borrador: VersionPagina | null;
  publicada: VersionPagina | null;
  imagenes: { archivo_id: string; url: string }[];
  urls_expiran_en: string | null;
}

export interface SitioDePaginasRespuesta {
  id: string;
  producto_codigo: string;
  producto_nombre: string;
  host: string;
  marca: {
    color_primario: string;
    color_secundario: string;
    tipografia: string;
    logo_url: string | null;
    urls_expiran_en: string | null;
  };
  marco: MarcoResuelto;
}

export interface CargaCrearPagina {
  titulo: string;
  slug: string;
}

/** Cuerpo del `PUT /v1/cms/paginas/{id}/borrador`, con la versión de la página que se leyó. */
export interface CargaGuardarBorrador extends CargaCrearPagina {
  bloques: BloquePagina[];
  version: number;
}

export function aPaginaResumen(respuesta: ResumenPaginaRespuesta): PaginaResumen {
  return {
    id: respuesta.id,
    slug: respuesta.slug,
    titulo: respuesta.titulo,
    estado: respuesta.estado,
    esPortada: respuesta.es_portada,
    versionPublicada: respuesta.version_publicada,
    publicadaEn: respuesta.publicada_en,
    tieneBorrador: respuesta.tiene_borrador,
    actualizadoEn: respuesta.actualizado_en,
    version: respuesta.version,
  };
}

export function aPaginaDetalle(respuesta: DetallePaginaRespuesta): PaginaDetalle {
  return {
    ...aPaginaResumen(respuesta),
    borrador: respuesta.borrador,
    publicada: respuesta.publicada,
    imagenes: Object.fromEntries(respuesta.imagenes.map((imagen) => [imagen.archivo_id, imagen.url])),
    urlsExpiranEn: respuesta.urls_expiran_en,
  };
}

export function aSitioDePaginas(respuesta: SitioDePaginasRespuesta): SitioDePaginas {
  return {
    id: respuesta.id,
    productoCodigo: respuesta.producto_codigo,
    productoNombre: respuesta.producto_nombre,
    host: respuesta.host,
    marca: {
      colorPrimario: respuesta.marca.color_primario,
      colorSecundario: respuesta.marca.color_secundario,
      tipografia: respuesta.marca.tipografia,
      logoUrl: respuesta.marca.logo_url,
    },
    marco: structuredClone(respuesta.marco),
  };
}

/** El editor parte del borrador si existe; si no, de la versión publicada. */
export function versionEditable(pagina: PaginaDetalle): VersionPagina | null {
  return pagina.borrador ?? pagina.publicada;
}
