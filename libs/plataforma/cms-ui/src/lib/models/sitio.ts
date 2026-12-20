import type { EstadoDominio } from './estado-dominio';
import type { MarcoSitio } from './marco';

export type TipoDominio = 'SUBDOMINIO' | 'PROPIO';
export type MotivoNoDisponible = 'FORMATO_INVALIDO' | 'RESERVADO' | 'EN_USO';

export interface RegistroDns {
  tipo: 'CNAME' | 'TXT';
  nombre: string;
  valor: string;
}

export interface DominioSitio {
  id: string;
  host: string;
  tipo: TipoDominio;
  estado: EstadoDominio;
  registrosDns: RegistroDns[];
  /** Instantes ISO. */
  verificacionDesde: string | null;
  ultimaVerificacionEn: string | null;
  ultimoError: string | null;
  version: number;
}

export interface MarcaSitio {
  colorPrimario: string;
  colorSecundario: string;
  tipografia: string;
  logoArchivoId: string | null;
  faviconArchivoId: string | null;
  /** URL firmada de 300 s. */
  logoUrl: string | null;
  faviconUrl: string | null;
}

export interface Sitio {
  id: string;
  productoCodigo: string;
  productoNombre: string;
  subdominio: string;
  activo: boolean;
  version: number;
  /** Los vigentes: el subdominio primero. */
  dominios: DominioSitio[];
  marca: MarcaSitio;
  /** Cabecera y pie con sus enlaces resueltos (84d). */
  marco: MarcoSitio;
}

export interface ProductoConSitio {
  productoCodigo: string;
  productoNombre: string;
  dominioBase: string;
}

export interface AdvertenciaMarca {
  codigo: string;
  campo: string;
  color: string;
  /** Contra blanco. */
  contraste: number;
}

export interface MarcaCambiada {
  sitio: Sitio;
  advertencias: AdvertenciaMarca[];
}

export interface Disponibilidad {
  disponible: boolean;
  motivo: MotivoNoDisponible | null;
}

export interface DominioRespuesta {
  id: string;
  host: string;
  tipo: TipoDominio;
  estado: EstadoDominio;
  registros_dns: RegistroDns[];
  verificacion_desde: string | null;
  ultima_verificacion_en: string | null;
  ultimo_error: string | null;
  version: number;
}

export interface SitioRespuesta {
  id: string;
  producto_codigo: string;
  producto_nombre: string;
  subdominio: string;
  idioma: string;
  activo: boolean;
  version: number;
  dominios: DominioRespuesta[];
  marca: {
    color_primario: string;
    color_secundario: string;
    tipografia: string;
    logo_archivo_id: string | null;
    favicon_archivo_id: string | null;
    logo_url: string | null;
    favicon_url: string | null;
    urls_expiran_en: string | null;
  };
  marco: MarcoSitio;
}

export interface ProductoConSitioRespuesta {
  producto_codigo: string;
  producto_nombre: string;
  dominio_base: string;
}

export interface MarcaCambiadaRespuesta {
  sitio: SitioRespuesta;
  advertencias: AdvertenciaMarca[];
}

export interface DisponibilidadRespuesta {
  disponible: boolean;
  motivo?: MotivoNoDisponible;
}

export interface CargaCrearSitio {
  producto_codigo: string;
  subdominio: string;
}

/** Cuerpo del `PUT /v1/cms/sitios/{id}/marca`, con la versión del sitio que se leyó. */
export interface CargaCambiarMarca {
  logo_archivo_id: string | null;
  favicon_archivo_id: string | null;
  color_primario: string;
  color_secundario: string;
  tipografia: string;
  version: number;
}

export function aDominioSitio(respuesta: DominioRespuesta): DominioSitio {
  return {
    id: respuesta.id,
    host: respuesta.host,
    tipo: respuesta.tipo,
    estado: respuesta.estado,
    registrosDns: respuesta.registros_dns.map((registro) => ({ ...registro })),
    verificacionDesde: respuesta.verificacion_desde,
    ultimaVerificacionEn: respuesta.ultima_verificacion_en,
    ultimoError: respuesta.ultimo_error,
    version: respuesta.version,
  };
}

export function aSitio(respuesta: SitioRespuesta): Sitio {
  return {
    id: respuesta.id,
    productoCodigo: respuesta.producto_codigo,
    productoNombre: respuesta.producto_nombre,
    subdominio: respuesta.subdominio,
    activo: respuesta.activo,
    version: respuesta.version,
    dominios: respuesta.dominios.map(aDominioSitio),
    marca: {
      colorPrimario: respuesta.marca.color_primario,
      colorSecundario: respuesta.marca.color_secundario,
      tipografia: respuesta.marca.tipografia,
      logoArchivoId: respuesta.marca.logo_archivo_id,
      faviconArchivoId: respuesta.marca.favicon_archivo_id,
      logoUrl: respuesta.marca.logo_url,
      faviconUrl: respuesta.marca.favicon_url,
    },
    marco: structuredClone(respuesta.marco),
  };
}

export function aProductoConSitio(respuesta: ProductoConSitioRespuesta): ProductoConSitio {
  return { productoCodigo: respuesta.producto_codigo, productoNombre: respuesta.producto_nombre, dominioBase: respuesta.dominio_base };
}

export function aMarcaCambiada(respuesta: MarcaCambiadaRespuesta): MarcaCambiada {
  return { sitio: aSitio(respuesta.sitio), advertencias: respuesta.advertencias.map((advertencia) => ({ ...advertencia })) };
}

export function aDisponibilidad(respuesta: DisponibilidadRespuesta): Disponibilidad {
  return { disponible: respuesta.disponible, motivo: respuesta.motivo ?? null };
}

export function subdominioDe(sitio: Sitio): DominioSitio | null {
  return sitio.dominios.find((dominio) => dominio.tipo === 'SUBDOMINIO') ?? null;
}

/** «donlucho.sazonpos.pe»; si la API no trajo el dominio del subdominio, solo la etiqueta. */
export function hostSubdominioDe(sitio: Sitio): string {
  return subdominioDe(sitio)?.host ?? sitio.subdominio;
}

/** «sazonpos.pe», sacado del host del subdominio: la API no lo repite en el sitio. */
export function dominioBaseDe(sitio: Sitio): string {
  const host = subdominioDe(sitio)?.host ?? '';
  const prefijo = `${sitio.subdominio}.`;
  return host.startsWith(prefijo) ? host.slice(prefijo.length) : host;
}

/** El sitio tiene a lo sumo un dominio propio vigente. */
export function dominioPropioDe(sitio: Sitio): DominioSitio | null {
  return sitio.dominios.find((dominio) => dominio.tipo === 'PROPIO') ?? null;
}
