import type { MotivoArchivoInvalido, UrlFirmada } from '../../application/ports/archivos-marca.js';
import {
  CATEGORIA_IMAGEN_PAGINA,
  ENTIDAD_ARCHIVO_PAGINA,
  VIGENCIA_URL_IMAGEN_SEGUNDOS,
  type ArchivosPagina,
} from '../../application/ports/archivos-pagina.js';
import { motivoArchivoInvalido, urlEnLinea, type ArchivosArc } from './archivo-asociado.arc.js';

/** Imágenes de los bloques sobre ARC, asociadas a la entidad `CMS_PAGINA` de su página. */
export class ArchivosPaginaArc implements ArchivosPagina {
  constructor(private readonly archivos: ArchivosArc) {}

  motivoInvalido(archivoId: string, paginaId: string): Promise<MotivoArchivoInvalido | null> {
    return motivoArchivoInvalido(this.archivos, archivoId, {
      categoria: CATEGORIA_IMAGEN_PAGINA,
      entidadTipo: ENTIDAD_ARCHIVO_PAGINA,
      entidadId: paginaId,
    });
  }

  urlFirmada(archivoId: string): Promise<UrlFirmada | null> {
    return urlEnLinea(this.archivos, archivoId, VIGENCIA_URL_IMAGEN_SEGUNDOS);
  }
}
