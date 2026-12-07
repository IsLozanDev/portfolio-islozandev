import type { ArchivoPort, ArchivoSistemaPort } from '@vitrina/plataforma/archivos';
import type { ArchivoEnvioAsincrono, ArchivosCpe } from '../../application/ports/archivos-cpe.js';
import type { UrlFirmada } from '../../application/ports/archivos-representacion.js';
import type { DocumentoElectronico } from '../../domain/documento-electronico.js';
import { PREFIJO_CDR } from '../pse/sunat/zip-sunat.js';
import { nombreArchivoSunat } from '../sunat/generar-xml-firmado.js';

/** Categoría sembrada en arc.categoria (01m_arc) para el XML y el CDR de los comprobantes. */
export const CATEGORIA_CPE = 'CPE_XML';
export const ENTIDAD_COMPROBANTE = 'FE_COMPROBANTE';
export const INTENTOS_SUBIDA_ARC = 3;
export const EVENTO_ARCHIVO_NO_GUARDADO = 'fe.envio.archivo_no_guardado';
const MIME_XML = 'application/xml';
const MIME_ZIP = 'application/zip';
/** TR-RN-027: el máximo que admite ARC. */
export const VIGENCIA_URL_SEGUNDOS = 900;
export const DESCARGA_COMO_ADJUNTO = 'attachment';

/** El worker no tiene ARCHIVO_PORT: allí se guardan y leen archivos, sin URL firmada. */
export class UrlDescargaNoDisponibleError extends Error {
  override readonly name = 'UrlDescargaNoDisponibleError';

  constructor() {
    super('La URL firmada no está disponible en el worker');
  }
}

export const SIN_URL_DESCARGA: Pick<ArchivoPort, 'urlDescarga'> = {
  urlDescarga: () => Promise.reject(new UrlDescargaNoDisponibleError()),
};

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

interface Subida {
  entidadTipo: string;
  entidadId: string;
  tipoArchivo: 'XML' | 'CDR';
  nombre: string;
  mime: string;
  bytes: Uint8Array;
}

/** El log del 52 lleva `comprobante_id`; los documentos del spec 55, su entidad y su id. */
function idEnLog({ entidadTipo, entidadId }: Subida): Record<string, string> {
  return entidadTipo === ENTIDAD_COMPROBANTE ? { comprobante_id: entidadId } : { entidad: entidadTipo, entidad_id: entidadId };
}

/**
 * Sobre `ARCHIVO_SISTEMA_PORT` de TR-ARC, con el tenant del contexto. Reintenta la subida en memoria; si sigue
 * fallando devuelve null y deja el log `fe.envio.archivo_no_guardado` (solo el nombre del error: el mensaje de
 * Storage puede llevar la ruta). El CDR que falte se recupera con getStatusCdr (spec 56).
 */
export class ArchivosCpeArc implements ArchivosCpe {
  constructor(
    private readonly archivos: ArchivoSistemaPort,
    private readonly avisar: Registrar,
    /** ARCHIVO_PORT en la API (spec 57); en el worker, SIN_URL_DESCARGA. */
    private readonly descargas: Pick<ArchivoPort, 'urlDescarga'> = SIN_URL_DESCARGA,
  ) {}

  guardarXml(comprobanteId: string, documento: DocumentoElectronico, xml: Uint8Array): Promise<string | null> {
    return this.subir({ entidadTipo: ENTIDAD_COMPROBANTE, entidadId: comprobanteId, tipoArchivo: 'XML', nombre: `${nombreArchivoSunat(documento)}.xml`, mime: MIME_XML, bytes: xml });
  }

  guardarCdr(comprobanteId: string, documento: DocumentoElectronico, cdr: Uint8Array): Promise<string | null> {
    return this.subir({ entidadTipo: ENTIDAD_COMPROBANTE, entidadId: comprobanteId, tipoArchivo: 'CDR', nombre: `${PREFIJO_CDR}${nombreArchivoSunat(documento)}.zip`, mime: MIME_ZIP, bytes: cdr });
  }

  guardarXmlAsincrono({ entidad, id, nombreArchivo }: ArchivoEnvioAsincrono, xml: Uint8Array): Promise<string | null> {
    return this.subir({ entidadTipo: entidad, entidadId: id, tipoArchivo: 'XML', nombre: `${nombreArchivo}.xml`, mime: MIME_XML, bytes: xml });
  }

  guardarCdrAsincrono({ entidad, id, nombreArchivo }: ArchivoEnvioAsincrono, cdr: Uint8Array): Promise<string | null> {
    return this.subir({ entidadTipo: entidad, entidadId: id, tipoArchivo: 'CDR', nombre: `${PREFIJO_CDR}${nombreArchivo}.zip`, mime: MIME_ZIP, bytes: cdr });
  }

  urlDescarga(archivoId: string): Promise<UrlFirmada> {
    return this.descargas.urlDescarga({ archivoId, disposicion: DESCARGA_COMO_ADJUNTO, vigenciaSegundos: VIGENCIA_URL_SEGUNDOS });
  }

  private async subir(subida: Subida): Promise<string | null> {
    let ultimoError: unknown;
    for (let intento = 1; intento <= INTENTOS_SUBIDA_ARC; intento += 1) {
      try {
        const { archivoId } = await this.archivos.guardar({
          categoria: CATEGORIA_CPE,
          nombreOriginal: subida.nombre,
          mime: subida.mime,
          bytes: subida.bytes,
          entidadTipo: subida.entidadTipo,
          entidadId: subida.entidadId,
        });
        return archivoId;
      } catch (error) {
        ultimoError = error;
      }
    }
    this.avisar(EVENTO_ARCHIVO_NO_GUARDADO, {
      ...idEnLog(subida),
      archivo: subida.tipoArchivo,
      intentos: INTENTOS_SUBIDA_ARC,
      error: ultimoError instanceof Error ? ultimoError.name : 'desconocido',
    });
    return null;
  }
}
