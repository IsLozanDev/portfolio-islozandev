-- Deja arc como lo dejó 01y_org_identidad_empresa. Se niega si hay archivos CPE_PDF: borrar la categoría los dejaría
-- huérfanos. En un DO para que el NO FORCE (el dueño ve las filas de todos los tenants) no quede si se corta.
DO $$
BEGIN
  ALTER TABLE arc.archivo NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM arc.archivo WHERE categoria = 'CPE_PDF') THEN
    RAISE EXCEPTION 'Hay archivos CPE_PDF: bórralos (y sus objetos en Storage) antes de revertir 01z_arc_categoria_cpe_pdf'
      USING ERRCODE = 'object_in_use';
  END IF;
  ALTER TABLE arc.archivo FORCE ROW LEVEL SECURITY;

  EXECUTE format('GRANT DELETE ON arc.categoria TO %I', current_user);
  DELETE FROM arc.categoria WHERE codigo = 'CPE_PDF';
  EXECUTE format('REVOKE DELETE ON arc.categoria FROM %I', current_user);
END
$$;
