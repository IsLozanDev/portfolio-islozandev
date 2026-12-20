import type { Dominio, EstadoDominio, RegistroDns, TipoDominio } from '../domain/dominio.js';
import type { Marca } from '../domain/marca.js';
import type { Sitio } from '../domain/sitio.js';
import type { DependenciasCms } from './dependencias-cms.js';
import type { ArchivosMarca, UrlFirmada } from './ports/archivos-marca.js';
import { resolverMarcoDelSitio, type MarcoResuelto } from './resolver-marco.js';

export interface VistaDominio {
  id: string;
  host: string;
  tipo: TipoDominio;
  estado: EstadoDominio;
  registrosDns: readonly RegistroDns[];
  verificacionDesde: Date | null;
  ultimaVerificacionEn: Date | null;
  ultimoError: string | null;
  version: number;
}

export interface VistaMarca {
  colorPrimario: string;
  colorSecundario: string;
  tipografia: string;
  logoArchivoId: string | null;
  faviconArchivoId: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  /** La primera en vencer de las dos URL firmadas; null sin URL. */
  urlsExpiranEn: Date | null;
}

export interface VistaSitio {
  id: string;
  productoCodigo: string;
  /** De `seg.producto`; sin nombre registrado, el código (spec 83b). */
  productoNombre: string;
  subdominio: string;
  idioma: string;
  activo: boolean;
  version: number;
  dominios: VistaDominio[];
  marca: VistaMarca;
  /** La cabecera y el pie con los enlaces resueltos (84d); `{ navegacion: [], legales: {} }` sin configurar. */
  marco: MarcoResuelto;
  creadoEn: Date;
  actualizadoEn: Date;
}

export type DependenciasVistaSitio = Pick<DependenciasCms, 'dominios' | 'archivosMarca' | 'nombresProductos' | 'paginas'>;

/**
 * Dentro de la transacción activa: lee los dominios vigentes, el nombre del producto y las páginas que enlaza el marco,
 * y firma logo y favicon.
 */
export async function vistaDe(dependencias: DependenciasVistaSitio, sitio: Sitio): Promise<VistaSitio> {
  const [dominios, productoNombre, marco] = await Promise.all([
    dependencias.dominios.vigentesDelSitio(sitio.id),
    dependencias.nombresProductos.nombreDe(sitio.productoCodigo),
    resolverMarcoDelSitio(dependencias.paginas, sitio.id, sitio.marco),
  ]);
  return {
    id: sitio.id,
    productoCodigo: sitio.productoCodigo,
    productoNombre,
    subdominio: sitio.subdominio,
    idioma: sitio.idioma,
    activo: sitio.activo,
    version: sitio.version,
    dominios: dominios.map(vistaDominio),
    marca: await vistaMarca(dependencias.archivosMarca, sitio.marca),
    marco,
    creadoEn: sitio.creadoEn,
    actualizadoEn: sitio.actualizadoEn,
  };
}

export function vistaDominio(dominio: Dominio): VistaDominio {
  return {
    id: dominio.id,
    host: dominio.host,
    tipo: dominio.tipo,
    estado: dominio.estado,
    registrosDns: dominio.registrosDns,
    verificacionDesde: dominio.verificacionDesde,
    ultimaVerificacionEn: dominio.ultimaVerificacionEn,
    ultimoError: dominio.ultimoError,
    version: dominio.version,
  };
}

export async function vistaMarca(archivosMarca: ArchivosMarca, marca: Marca): Promise<VistaMarca> {
  const [logo, favicon] = await Promise.all([firmar(archivosMarca, marca.logoArchivoId), firmar(archivosMarca, marca.faviconArchivoId)]);
  return {
    colorPrimario: marca.colorPrimario,
    colorSecundario: marca.colorSecundario,
    tipografia: marca.tipografia,
    logoArchivoId: marca.logoArchivoId,
    faviconArchivoId: marca.faviconArchivoId,
    logoUrl: logo?.url ?? null,
    faviconUrl: favicon?.url ?? null,
    urlsExpiranEn: primeraEnVencer(logo, favicon),
  };
}

function firmar(archivosMarca: ArchivosMarca, archivoId: string | null): Promise<UrlFirmada | null> {
  return archivoId ? archivosMarca.urlFirmada(archivoId) : Promise.resolve(null);
}

function primeraEnVencer(...urls: Array<UrlFirmada | null>): Date | null {
  const vencimientos = urls.filter((url): url is UrlFirmada => url !== null).map((url) => url.expiraEn.getTime());
  return vencimientos.length === 0 ? null : new Date(Math.min(...vencimientos));
}
