import type { MotivoArchivoInvalido, UrlFirmada } from './archivos-marca.js';

export const ENTIDAD_ARCHIVO_PAGINA = 'CMS_PAGINA';
export const CATEGORIA_IMAGEN_PAGINA = 'CMS_IMAGEN';
export const VIGENCIA_URL_IMAGEN_SEGUNDOS = 300;

/** Imágenes de los bloques de una página en TR-ARC, del tenant del contexto. */
export interface ArchivosPagina {
  /** `null` si el archivo es `CMS_IMAGEN`, está `DISPONIBLE` y asociado a esa página. */
  motivoInvalido(archivoId: string, paginaId: string): Promise<MotivoArchivoInvalido | null>;
  /** `null` si el archivo ya no se puede descargar: el editor la muestra rota. */
  urlFirmada(archivoId: string): Promise<UrlFirmada | null>;
}
