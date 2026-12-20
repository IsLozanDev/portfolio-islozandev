import { ArchivoNoDisponibleError, ArchivoNoEncontradoError, type ArchivoPort, type EstadoArchivo } from '@vitrina/plataforma/archivos';
import type { MotivoArchivoInvalido, UrlFirmada } from '../../application/ports/archivos-marca.js';

const ESTADO_DISPONIBLE = 'DISPONIBLE';
/** Para `<img>`: el navegador lo muestra en vez de descargarlo. */
const DISPOSICION_EN_LINEA = 'inline';

export type ArchivosArc = Pick<ArchivoPort, 'estado' | 'urlDescarga'>;

export interface Asociacion {
  categoria: string;
  entidadTipo: string;
  entidadId: string;
}

/**
 * Por qué un archivo de ARC no sirve para esa entidad, o `null`. ARC solo ve archivos del tenant del contexto, así que
 * uno de otro tenant llega como NO_ENCONTRADO (TR-RNF-010).
 */
export async function motivoArchivoInvalido(archivos: ArchivosArc, archivoId: string, esperado: Asociacion): Promise<MotivoArchivoInvalido | null> {
  const archivo = await estadoDe(archivos, archivoId);
  if (!archivo) return 'NO_ENCONTRADO';
  if (archivo.categoria !== esperado.categoria) return 'CATEGORIA';
  if (archivo.entidadTipo !== esperado.entidadTipo || archivo.entidadId !== esperado.entidadId) return 'OTRA_ENTIDAD';
  if (archivo.estado !== ESTADO_DISPONIBLE) return 'NO_DISPONIBLE';
  return null;
}

/** URL firmada para mostrar el archivo, o `null` si ya no se puede descargar. */
export async function urlEnLinea(archivos: ArchivosArc, archivoId: string, vigenciaSegundos: number): Promise<UrlFirmada | null> {
  try {
    return await archivos.urlDescarga({ archivoId, disposicion: DISPOSICION_EN_LINEA, vigenciaSegundos });
  } catch (error) {
    if (error instanceof ArchivoNoEncontradoError || error instanceof ArchivoNoDisponibleError) return null;
    throw error;
  }
}

async function estadoDe(archivos: ArchivosArc, archivoId: string): Promise<EstadoArchivo | null> {
  try {
    return await archivos.estado(archivoId);
  } catch (error) {
    if (error instanceof ArchivoNoEncontradoError) return null;
    throw error;
  }
}
