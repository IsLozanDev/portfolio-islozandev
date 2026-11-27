/** Puente a TR-ARC para la representación impresa, como ArchivosCpe del 52. Del tenant del contexto. */
export interface ArchivosRepresentacion {
  /** Guarda el PDF (categoría CPE_PDF) asociado al comprobante; devuelve el id del archivo. */
  guardarPdf(comprobanteId: string, nombre: string, pdf: Uint8Array): Promise<string>;
  /** Bytes de la versión vigente: el ticket guardado o el logo de la empresa. */
  leer(archivoId: string): Promise<Uint8Array>;
  /** URL firmada de 900 s que descarga con el nombre con que se guardó (TR-RN-027). */
  urlDescarga(archivoId: string): Promise<UrlFirmada>;
}

export interface UrlFirmada {
  url: string;
  expiraEn: Date;
}
