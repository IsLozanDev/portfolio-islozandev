import { SitioNoEncontradoError } from '../domain/errores.js';
import { Marca } from '../domain/marca.js';
import type { DependenciasCms } from './dependencias-cms.js';
import type { SitioPublico } from './ports/lectura-publica.js';
import { vistaMarca, type VistaMarca } from './vista-sitio.js';

export interface SitioResuelto {
  sitioId: string;
  productoCodigo: string;
  host: string;
  idioma: string;
  marca: Omit<VistaMarca, 'logoArchivoId' | 'faviconArchivoId'>;
}

/**
 * La ruta pública: el sitio de un host `ACTIVO` con su marca y URLs firmadas de 300 s. Sin `tenant_id` en la
 * respuesta. Firma en el tenant del sitio y sin usuario: el autorizador de `CMS_SITIO` lo admite solo para un sitio
 * activo del tenant, y aquí solo se firman el logo y el favicon vigentes de la marca.
 */
export class ResolverSitioPorHost {
  constructor(private readonly dependencias: Pick<DependenciasCms, 'contexto' | 'lecturaPublica' | 'archivosMarca'>) {}

  async ejecutar(host: string): Promise<SitioResuelto> {
    const { contexto, lecturaPublica, archivosMarca } = this.dependencias;
    const sitio = await lecturaPublica.sitioPorHost(host);
    if (!sitio) throw new SitioNoEncontradoError();
    const marca = await contexto.run({ tenantId: sitio.tenantId }, () => vistaMarca(archivosMarca, marcaDe(sitio)));
    return { sitioId: sitio.sitioId, productoCodigo: sitio.productoCodigo, host: sitio.host, idioma: sitio.idioma, marca: marcaSinArchivos(marca) };
  }
}

function marcaSinArchivos(marca: VistaMarca): SitioResuelto['marca'] {
  return {
    colorPrimario: marca.colorPrimario,
    colorSecundario: marca.colorSecundario,
    tipografia: marca.tipografia,
    logoUrl: marca.logoUrl,
    faviconUrl: marca.faviconUrl,
    urlsExpiranEn: marca.urlsExpiranEn,
  };
}

function marcaDe(sitio: SitioPublico): Marca {
  return Marca.crear({
    logoArchivoId: sitio.logoArchivoId,
    faviconArchivoId: sitio.faviconArchivoId,
    colorPrimario: sitio.colorPrimario,
    colorSecundario: sitio.colorSecundario,
    tipografia: sitio.tipografia,
  });
}
