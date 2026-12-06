export const AGREGADO_SITIO = 'cms_sitio';
export const AGREGADO_DOMINIO = 'cms_dominio';
export const VERSION_ESQUEMA_CMS = 1;

/** Eventos del CMS en el outbox, en schema_version 1 (spec 83). El SRS solo nombra `cms.pagina_publicada` (84). */
export const EVENTOS_CMS = {
  sitioCreado: 'cms.sitio.creado',
  marcaActualizada: 'cms.marca.actualizada',
  dominioRegistrado: 'cms.dominio.registrado',
  dominioActivado: 'cms.dominio.activado',
  dominioFallido: 'cms.dominio.fallido',
  dominioRetirado: 'cms.dominio.retirado',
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

/** Payload común de los eventos de dominio: sin datos personales. */
export interface DominioCambiado {
  dominio_id: string;
  sitio_id: string;
  producto_codigo: string;
  host: string;
  tipo: string;
}
