export const ENTIDAD_ARCHIVO_SITIO = 'CMS_SITIO';
export const CATEGORIA_LOGO_SITIO = 'CMS_LOGO';
export const CATEGORIA_FAVICON_SITIO = 'CMS_FAVICON';
export const VIGENCIA_URL_MARCA_SEGUNDOS = 300;

export const MOTIVOS_ARCHIVO_INVALIDO = ['NO_ENCONTRADO', 'CATEGORIA', 'OTRA_ENTIDAD', 'NO_DISPONIBLE'] as const;
export type MotivoArchivoInvalido = (typeof MOTIVOS_ARCHIVO_INVALIDO)[number];

export interface UrlFirmada {
  url: string;
  expiraEn: Date;
}

/** Logo y favicon del sitio en TR-ARC, del tenant del contexto (TR-RN-027). */
export interface ArchivosMarca {
  /** `null` si el archivo es de esa categoría, está `DISPONIBLE` y asociado a ese sitio. */
  motivoInvalido(archivoId: string, sitioId: string, categoria: string): Promise<MotivoArchivoInvalido | null>;
  /** `null` si el archivo ya no se puede descargar: la marca se muestra sin él. */
  urlFirmada(archivoId: string): Promise<UrlFirmada | null>;
}
