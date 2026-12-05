/** Un trabajo de la cola `fe-resumenes`: el worker lee el documento con el contexto de su tenant. */
export interface TrabajoResumenFe {
  tenantId: string;
  /** RESUMEN: fe.resumen_diario; BAJA: fe.comunicacion_baja. */
  clase: ClaseEnvioAsincrono;
  documentoId: string;
}

export const CLASES_ENVIO_ASINCRONO = ['RESUMEN', 'BAJA'] as const;
export type ClaseEnvioAsincrono = (typeof CLASES_ENVIO_ASINCRONO)[number];

export interface ColaResumenesFe {
  /** jobId = `enviar-${documentoId}`: un `fe.baja.solicitada` reentregado no encola otro envío. */
  encolarEnvio(trabajo: TrabajoResumenFe): Promise<void>;
  /** jobId = `ticket-${documentoId}`, con la espera de un minuto antes de la primera consulta. */
  encolarConsulta(trabajo: TrabajoResumenFe): Promise<void>;
}
