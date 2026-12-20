export const AGREGADO_SITIO = 'cms_sitio';
export const AGREGADO_DOMINIO = 'cms_dominio';
export const AGREGADO_PAGINA = 'cms_pagina';
export const VERSION_ESQUEMA_CMS = 1;

/** Eventos del CMS en el outbox, en schema_version 1 (specs 83, 84 y 84d). Siguen `cms.<entidad>.<hecho>`, no `cms.pagina_publicada` del SRS. */
export const EVENTOS_CMS = {
  sitioCreado: 'cms.sitio.creado',
  marcaActualizada: 'cms.marca.actualizada',
  marcoActualizado: 'cms.marco.actualizado',
  dominioRegistrado: 'cms.dominio.registrado',
  dominioActivado: 'cms.dominio.activado',
  dominioFallido: 'cms.dominio.fallido',
  dominioRetirado: 'cms.dominio.retirado',
  paginaPublicada: 'cms.pagina.publicada',
  paginaDespublicada: 'cms.pagina.despublicada',
  portadaCambiada: 'cms.portada.cambiada',
} as const;

/** `host`: el del subdominio de la plataforma con el que nace el sitio. */
export interface SitioCreado {
  sitio_id: string;
  producto_codigo: string;
  subdominio: string;
  host: string;
}

export interface MarcaActualizada {
  sitio_id: string;
  producto_codigo: string;
}

/** Sin datos de contacto del marco: solo ids (TR-RNF-026). */
export interface MarcoActualizado {
  sitio_id: string;
  producto_codigo: string;
}

/** Payload común de los eventos de dominio: sin datos personales. */
export interface DominioCambiado {
  dominio_id: string;
  sitio_id: string;
  producto_codigo: string;
  host: string;
  tipo: string;
}

/** Sin hosts: el render los resuelve por `sitio_id`, y el evento no envejece si cambia un dominio. */
export interface PaginaPublicada {
  pagina_id: string;
  sitio_id: string;
  producto_codigo: string;
  slug: string;
  version: number;
  es_portada: boolean;
}

export interface PaginaDespublicada {
  pagina_id: string;
  sitio_id: string;
  producto_codigo: string;
  slug: string;
}

/** `pagina_anterior_id` y `slug_anterior` son nulos si el sitio no tenía portada. */
export interface PortadaCambiada {
  sitio_id: string;
  producto_codigo: string;
  pagina_id: string;
  slug: string;
  pagina_anterior_id: string | null;
  slug_anterior: string | null;
}
