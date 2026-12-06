import type { DominioRespuesta, DominioSitio, Sitio, SitioRespuesta } from '../lib/models/sitio';

export const SITIO_ID = '0193f3a0-0000-7000-8000-000000000501';
export const SUBDOMINIO_ID = '0193f3a0-0000-7000-8000-000000000601';
export const DOMINIO_PROPIO_ID = '0193f3a0-0000-7000-8000-000000000602';
export const LOGO_ID = '0193f3a0-0000-7000-8000-000000000701';
export const VERIFICANDO_DESDE = '2026-12-05T15:00:00.000Z';

export function respuestaSubdominio(): DominioRespuesta {
  return {
    id: SUBDOMINIO_ID,
    host: 'donlucho.sazonpos.pe',
    tipo: 'SUBDOMINIO',
    estado: 'ACTIVO',
    registros_dns: [],
    verificacion_desde: null,
    ultima_verificacion_en: null,
    ultimo_error: null,
    version: 1,
  };
}

export function respuestaDominioPropio(cambios: Partial<DominioRespuesta> = {}): DominioRespuesta {
  return {
    id: DOMINIO_PROPIO_ID,
    host: 'www.polleriadonlucho.pe',
    tipo: 'PROPIO',
    estado: 'PENDIENTE_DNS',
    registros_dns: [
      { tipo: 'CNAME', nombre: 'www.polleriadonlucho.pe', valor: 'cname.sazonpos.pe' },
      { tipo: 'TXT', nombre: '_vitrina.www.polleriadonlucho.pe', valor: 'vitrina-verificacion=abc123' },
    ],
    verificacion_desde: VERIFICANDO_DESDE,
    ultima_verificacion_en: null,
    ultimo_error: null,
    version: 0,
    ...cambios,
  };
}

export function respuestaSitio(cambios: Partial<SitioRespuesta> = {}): SitioRespuesta {
  return {
    id: SITIO_ID,
    producto_codigo: 'REST',
    producto_nombre: 'SazónPOS',
    subdominio: 'donlucho',
    idioma: 'es-PE',
    activo: true,
    version: 2,
    dominios: [respuestaSubdominio()],
    marca: {
      color_primario: '#047857',
      color_secundario: '#065f46',
      tipografia: 'Roboto',
      logo_archivo_id: null,
      favicon_archivo_id: null,
      logo_url: null,
      favicon_url: null,
      urls_expiran_en: null,
    },
    ...cambios,
  };
}

export function subdominioDePrueba(): DominioSitio {
  return {
    id: SUBDOMINIO_ID,
    host: 'donlucho.sazonpos.pe',
    tipo: 'SUBDOMINIO',
    estado: 'ACTIVO',
    registrosDns: [],
    verificacionDesde: null,
    ultimaVerificacionEn: null,
    ultimoError: null,
    version: 1,
  };
}

export function dominioPropioDePrueba(cambios: Partial<DominioSitio> = {}): DominioSitio {
  return {
    id: DOMINIO_PROPIO_ID,
    host: 'www.polleriadonlucho.pe',
    tipo: 'PROPIO',
    estado: 'PENDIENTE_DNS',
    registrosDns: [
      { tipo: 'CNAME', nombre: 'www.polleriadonlucho.pe', valor: 'cname.sazonpos.pe' },
      { tipo: 'TXT', nombre: '_vitrina.www.polleriadonlucho.pe', valor: 'vitrina-verificacion=abc123' },
    ],
    verificacionDesde: VERIFICANDO_DESDE,
    ultimaVerificacionEn: null,
    ultimoError: null,
    version: 0,
    ...cambios,
  };
}

export function sitioDePrueba(cambios: Partial<Sitio> = {}): Sitio {
  return {
    id: SITIO_ID,
    productoCodigo: 'REST',
    productoNombre: 'SazónPOS',
    subdominio: 'donlucho',
    activo: true,
    version: 2,
    dominios: [subdominioDePrueba()],
    marca: {
      colorPrimario: '#047857',
      colorSecundario: '#065f46',
      tipografia: 'Roboto',
      logoArchivoId: null,
      faviconArchivoId: null,
      logoUrl: null,
      faviconUrl: null,
    },
    ...cambios,
  };
}
