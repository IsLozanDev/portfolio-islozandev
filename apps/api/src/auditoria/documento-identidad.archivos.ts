import type { DocumentoArco, DocumentoIdentidadArco } from '@vitrina/plataforma/auditoria';
import { ArchivoNoEncontradoError, type ArchivoPort } from '@vitrina/plataforma/archivos';

/**
 * Spec 64: AUD valida el documento de identidad del titular sobre ARC. Vive aquí porque aud no importa arc (PL-10).
 * ARC solo ve archivos del tenant del contexto, así que uno de otro tenant llega como no encontrado (TR-RNF-010).
 */
export class DocumentoIdentidadArchivos implements DocumentoIdentidadArco {
  constructor(private readonly archivos: Pick<ArchivoPort, 'estado'>) {}

  async describir(archivoId: string): Promise<DocumentoArco | null> {
    try {
      const { categoria, entidadTipo, entidadId, estado } = await this.archivos.estado(archivoId);
      return { categoria, entidadTipo, entidadId, estado };
    } catch (error) {
      if (error instanceof ArchivoNoEncontradoError) return null;
      throw error;
    }
  }
}
