import {
  ENTIDAD_ARCHIVO_SITIO,
  VIGENCIA_URL_MARCA_SEGUNDOS,
  type ArchivosMarca,
  type MotivoArchivoInvalido,
  type UrlFirmada,
} from '../../application/ports/archivos-marca.js';
import { motivoArchivoInvalido, urlEnLinea, type ArchivosArc } from './archivo-asociado.arc.js';

/** Logo y favicon sobre ARC, como el logo de empresa del 17d. */
export class ArchivosMarcaArc implements ArchivosMarca {
  constructor(private readonly archivos: ArchivosArc) {}

  motivoInvalido(archivoId: string, sitioId: string, categoria: string): Promise<MotivoArchivoInvalido | null> {
    return motivoArchivoInvalido(this.archivos, archivoId, { categoria, entidadTipo: ENTIDAD_ARCHIVO_SITIO, entidadId: sitioId });
  }

  urlFirmada(archivoId: string): Promise<UrlFirmada | null> {
    return urlEnLinea(this.archivos, archivoId, VIGENCIA_URL_MARCA_SEGUNDOS);
  }
}
