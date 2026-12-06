/** Lo que `cms.sitio_por_host` devuelve de un dominio `ACTIVO` de un sitio activo. */
export interface SitioPublico {
  tenantId: string;
  sitioId: string;
  productoCodigo: string;
  host: string;
  idioma: string;
  colorPrimario: string;
  colorSecundario: string;
  tipografia: string;
  logoArchivoId: string | null;
  faviconArchivoId: string | null;
}

export interface DominioPorVerificar {
  dominioId: string;
  tenantId: string;
}

/** Lecturas sin contexto de tenant, por funciones `SECURITY DEFINER` (TR-RNF-010: solo devuelven lo mínimo). */
export interface LecturaPublica {
  sitioPorHost(host: string): Promise<SitioPublico | null>;
  dominiosPorVerificar(): Promise<DominioPorVerificar[]>;
  subdominioOcupado(subdominio: string): Promise<boolean>;
}
