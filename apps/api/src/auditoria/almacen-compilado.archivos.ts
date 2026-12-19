import type { ArchivoSistemaPort } from '@vitrina/plataforma/archivos';
import { CATEGORIA_COMPILADO_ARCO, ENTIDAD_SOLICITUD_ARCO, MIME_COMPILADO_ARCO, type AlmacenCompiladoArco, type CompiladoPorGuardar } from '@vitrina/plataforma/auditoria';

/**
 * Spec 65: el compilado de un ACCESO en TR-ARC, categoría COMPILADO_ARCO (sensible: ARC audita cada descarga). Vive aquí
 * porque aud no importa arc (PL-10). Nace DISPONIBLE, así que puede adjuntarse al correo en la misma transacción.
 */
export class AlmacenCompiladoArchivos implements AlmacenCompiladoArco {
  constructor(private readonly archivos: Pick<ArchivoSistemaPort, 'guardar'>) {}

  async guardar({ solicitudId, nombre, contenido }: CompiladoPorGuardar): Promise<string> {
    const { archivoId } = await this.archivos.guardar({
      categoria: CATEGORIA_COMPILADO_ARCO,
      nombreOriginal: nombre,
      mime: MIME_COMPILADO_ARCO,
      bytes: contenido,
      entidadTipo: ENTIDAD_SOLICITUD_ARCO,
      entidadId: solicitudId,
    });
    return archivoId;
  }
}
