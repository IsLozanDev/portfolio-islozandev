-- 01z · Archivos TR-ARC: categoría CPE_PDF para la representación impresa del comprobante (spec 53). PostgreSQL 16.
-- Reversible: rollback/01z_arc_categoria_cpe_pdf.sql. No es sensible: un comprobante no lo es más que su XML (CPE_XML),
-- y DOCUMENTO auditaría cada descarga.

-- 01m_arc.sql le quitó INSERT sobre arc.categoria al rol que migra: se le devuelve solo para sembrar CPE_PDF.
DO $$
BEGIN
  EXECUTE format('GRANT INSERT ON arc.categoria TO %I', current_user);
  INSERT INTO arc.categoria (codigo, mimes_permitidos, tamano_max_bytes, sensible)
  VALUES ('CPE_PDF', ARRAY['application/pdf'], 5242880, false);
  EXECUTE format('REVOKE INSERT ON arc.categoria FROM %I', current_user);
END
$$;
