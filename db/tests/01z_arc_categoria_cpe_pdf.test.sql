-- Prueba de 01z_arc_categoria_cpe_pdf (spec 53). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM arc.categoria
                  WHERE codigo = 'CPE_PDF' AND tamano_max_bytes = 5242880 AND NOT sensible
                    AND mimes_permitidos = ARRAY['application/pdf']) THEN
    RAISE EXCEPTION 'falta la categoría CPE_PDF de 5 MB con application/pdf, no sensible';
  END IF;
END $$;
