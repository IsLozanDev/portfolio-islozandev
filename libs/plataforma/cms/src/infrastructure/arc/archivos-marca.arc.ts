import { ArchivoNoDisponibleError, ArchivoNoEncontradoError, type ArchivoPort, type EstadoArchivo } from '@vitrina/plataforma/archivos';
import {
  ENTIDAD_ARCHIVO_SITIO,
  VIGENCIA_URL_MARCA_SEGUNDOS,
  type ArchivosMarca,
  type MotivoArchivoInvalido,
  type UrlFirmada,
} from '../../application/ports/archivos-marca.js';

const ESTADO_DISPONIBLE = 'DISPONIBLE';
/** Para `<img>`: el navegador lo muestra en vez de descargarlo. */
const DISPOSICION_EN_LINEA = 'inline';

/**
 * Logo y favicon sobre ARC, como el logo de empresa del 17d. ARC solo ve archivos del tenant del contexto, así que
 * uno de otro tenant llega como NO_ENCONTRADO (TR-RNF-010).
 */
export class ArchivosMarcaArc implements ArchivosMarca {
  constructor(private readonly archivos: Pick<ArchivoPort, 'estado' | 'urlDescarga'>) {}

  async motivoInvalido(archivoId: string, sitioId: string, categoria: string): Promise<MotivoArchivoInvalido | null> {
    const archivo = await this.estadoDe(archivoId);
    if (!archivo) return 'NO_ENCONTRADO';
    if (archivo.categoria !== categoria) return 'CATEGORIA';
    if (archivo.entidadTipo !== ENTIDAD_ARCHIVO_SITIO || archivo.entidadId !== sitioId) return 'OTRA_ENTIDAD';
    if (archivo.estado !== ESTADO_DISPONIBLE) return 'NO_DISPONIBLE';
    return null;
  }

  async urlFirmada(archivoId: string): Promise<UrlFirmada | null> {
    try {
      return await this.archivos.urlDescarga({ archivoId, disposicion: DISPOSICION_EN_LINEA, vigenciaSegundos: VIGENCIA_URL_MARCA_SEGUNDOS });
    } catch (error) {
      if (error instanceof ArchivoNoEncontradoError || error instanceof ArchivoNoDisponibleError) return null;
      throw error;
    }
  }

  private async estadoDe(archivoId: string): Promise<EstadoArchivo | null> {
    try {
      return await this.archivos.estado(archivoId);
    } catch (error) {
      if (error instanceof ArchivoNoEncontradoError) return null;
      throw error;
    }
  }
}
