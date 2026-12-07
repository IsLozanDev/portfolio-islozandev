import type { DocumentoElectronico } from '../../domain/documento-electronico.js';
import type { UrlFirmada } from './archivos-representacion.js';

/**
 * El XML firmado y el CDR de un comprobante en TR-ARC (categoría CPE_XML). Devuelve el id del archivo o null si
 * la subida siguió fallando tras sus reintentos: el estado del comprobante se registra igual (spec 52).
 */
export interface ArchivosCpe {
  guardarXml(comprobanteId: string, documento: DocumentoElectronico, xml: Uint8Array): Promise<string | null>;
  guardarCdr(comprobanteId: string, documento: DocumentoElectronico, cdr: Uint8Array): Promise<string | null>;
  /** Spec 55: el XML del resumen (RC) o de la comunicación de baja (RA), con su nombre `RUC-RC-…`. */
  guardarXmlAsincrono(documento: ArchivoEnvioAsincrono, xml: Uint8Array): Promise<string | null>;
  guardarCdrAsincrono(documento: ArchivoEnvioAsincrono, cdr: Uint8Array): Promise<string | null>;
  /** Spec 57: URL firmada de 900 s que descarga el XML o el CDR como adjunto, con el nombre con que se guardó. */
  urlDescarga(archivoId: string): Promise<UrlFirmada>;
}

/** Spec 55: los archivos de un RC o un RA van a la entidad del documento, no a un comprobante. */
export const ENTIDADES_ENVIO_ASINCRONO = { resumen: 'FE_RESUMEN_DIARIO', baja: 'FE_COMUNICACION_BAJA' } as const;
export type EntidadEnvioAsincrono = (typeof ENTIDADES_ENVIO_ASINCRONO)[keyof typeof ENTIDADES_ENVIO_ASINCRONO];

export interface ArchivoEnvioAsincrono {
  entidad: EntidadEnvioAsincrono;
  id: string;
  /** `RUC-RC-AAAAMMDD-n`, sin extensión. */
  nombreArchivo: string;
}
