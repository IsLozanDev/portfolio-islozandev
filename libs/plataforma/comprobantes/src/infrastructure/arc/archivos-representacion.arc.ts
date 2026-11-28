import type { ArchivoPort, ArchivoSistemaPort } from '@vitrina/plataforma/archivos';
import type { ArchivosRepresentacion, UrlFirmada } from '../../application/ports/archivos-representacion.js';
import { ENTIDAD_COMPROBANTE } from './archivos-cpe.arc.js';

/** Categoría sembrada en arc.categoria (01z_arc_categoria_cpe_pdf): no sensible, no audita cada descarga. */
export const CATEGORIA_PDF = 'CPE_PDF';
const MIME_PDF = 'application/pdf';
/** TR-RN-027: el máximo que admite ARC. */
export const VIGENCIA_URL_SEGUNDOS = 900;
const DESCARGA_COMO_ADJUNTO = 'attachment';

/** El worker no tiene ARCHIVO_PORT: allí solo se asegura el PDF para adjuntarlo (spec 59), sin URL firmada. */
export class UrlDescargaNoDisponibleError extends Error {
  override readonly name = 'UrlDescargaNoDisponibleError';

  constructor() {
    super('La URL firmada de la representación no está disponible en el worker');
  }
}

export const SIN_URL_DESCARGA: Pick<ArchivoPort, 'urlDescarga'> = {
  urlDescarga: () => Promise.reject(new UrlDescargaNoDisponibleError()),
};

/** Sobre `ARCHIVO_SISTEMA_PORT` (guardar y leer) y `ARCHIVO_PORT` (URL firmada) de TR-ARC, con el tenant del contexto. */
export class ArchivosRepresentacionArc implements ArchivosRepresentacion {
  constructor(
    private readonly sistema: ArchivoSistemaPort,
    private readonly archivos: Pick<ArchivoPort, 'urlDescarga'>,
  ) {}

  async guardarPdf(comprobanteId: string, nombre: string, pdf: Uint8Array): Promise<string> {
    const { archivoId } = await this.sistema.guardar({
      categoria: CATEGORIA_PDF,
      nombreOriginal: nombre,
      mime: MIME_PDF,
      bytes: pdf,
      entidadTipo: ENTIDAD_COMPROBANTE,
      entidadId: comprobanteId,
    });
    return archivoId;
  }

  leer(archivoId: string): Promise<Uint8Array> {
    return this.sistema.leer(archivoId);
  }

  urlDescarga(archivoId: string): Promise<UrlFirmada> {
    return this.archivos.urlDescarga({ archivoId, disposicion: DESCARGA_COMO_ADJUNTO, vigenciaSegundos: VIGENCIA_URL_SEGUNDOS });
  }
}
