import { DocumentoIdentidadInvalidoError } from './errores-arco.js';

/** Categoría ARC del documento de identidad del titular, sensible: su descarga queda auditada (db/02q_aud_arco.sql). */
export const CATEGORIA_DOCUMENTO_IDENTIDAD = 'DOCUMENTO_IDENTIDAD';
/** `entidadTipo` con que el cliente sube el documento a ARC, con el id de la solicitud como `entidadId`. */
export const ENTIDAD_SOLICITUD_ARCO = 'aud.solicitud_arco';
const ESTADO_DISPONIBLE = 'DISPONIBLE';

/** Lo que ARC dice del archivo; null si no existe en el tenant. */
export interface DocumentoArco {
  categoria: string;
  entidadTipo: string;
  entidadId: string;
  estado: string;
}

/** TR-CA-218 adaptado: un DOCUMENTO_IDENTIDAD subido para esta solicitud y ya analizado. */
export function exigirDocumentoIdentidad(documento: DocumentoArco | null, solicitudId: string): void {
  if (!documento) throw new DocumentoIdentidadInvalidoError('NO_ENCONTRADO');
  if (documento.categoria !== CATEGORIA_DOCUMENTO_IDENTIDAD) throw new DocumentoIdentidadInvalidoError('CATEGORIA');
  if (documento.entidadTipo !== ENTIDAD_SOLICITUD_ARCO || documento.entidadId !== solicitudId) throw new DocumentoIdentidadInvalidoError('OTRA_ENTIDAD');
  if (documento.estado !== ESTADO_DISPONIBLE) throw new DocumentoIdentidadInvalidoError('NO_DISPONIBLE');
}
