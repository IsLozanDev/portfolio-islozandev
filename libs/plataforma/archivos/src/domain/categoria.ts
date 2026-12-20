/**
 * Códigos sembrados en `arc.categoria` (db/01m_arc.sql, LOGO en db/01y_org_identidad_empresa.sql, CPE_PDF en
 * db/01z_arc_categoria_cpe_pdf.sql, CMS_LOGO y CMS_FAVICON en db/02m_cms.sql, DOCUMENTO_IDENTIDAD en db/02q_aud_arco.sql, COMPILADO_ARCO en
 * db/02s_aud_arco_atencion.sql y CMS_IMAGEN en db/02u_cms_paginas.sql). El producto no crea categorías.
 */
export const CODIGOS_CATEGORIA = [
  'IMAGEN',
  'DOCUMENTO',
  'CPE_XML',
  'EVIDENCIA',
  'ADJUNTO_SOPORTE',
  'LOGO',
  'CPE_PDF',
  'CMS_LOGO',
  'CMS_FAVICON',
  'DOCUMENTO_IDENTIDAD',
  'COMPILADO_ARCO',
  'CMS_IMAGEN',
] as const;
export type CodigoCategoria = (typeof CODIGOS_CATEGORIA)[number];

const TAMANO_MINIMO_BYTES = 1;

/** Qué tipos y qué tamaño admite una categoría, y si sus descargas se auditan (`sensible`). */
export class CategoriaArchivo {
  constructor(
    readonly codigo: string,
    readonly mimesPermitidos: readonly string[],
    readonly tamanoMaxBytes: number,
    readonly sensible: boolean,
  ) {}

  admiteMime(mime: string): boolean {
    return this.mimesPermitidos.includes(mime);
  }

  admiteTamano(bytes: number): boolean {
    return Number.isInteger(bytes) && bytes >= TAMANO_MINIMO_BYTES && bytes <= this.tamanoMaxBytes;
  }
}
