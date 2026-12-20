-- Deja cms y arc.categoria como los dejó 02t_sync_esquemas: sin páginas ni la categoría CMS_IMAGEN (spec 84). Se niega
-- si hay archivos CMS_IMAGEN: borrar la categoría los dejaría huérfanos. En un DO para que el NO FORCE (el dueño ve las
-- filas de todos los tenants) no quede si se corta.
DO $$
BEGIN
  ALTER TABLE arc.archivo NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM arc.archivo WHERE categoria = 'CMS_IMAGEN') THEN
    RAISE EXCEPTION 'Hay archivos CMS_IMAGEN: bórralos (y sus objetos en Storage) antes de revertir 02u_cms_paginas'
      USING ERRCODE = 'object_in_use';
  END IF;
  ALTER TABLE arc.archivo FORCE ROW LEVEL SECURITY;

  EXECUTE format('GRANT DELETE ON arc.categoria TO %I', current_user);
  DELETE FROM arc.categoria WHERE codigo = 'CMS_IMAGEN';
  EXECUTE format('REVOKE DELETE ON arc.categoria FROM %I', current_user);
END
$$;

DROP TABLE cms.version_pagina;
DROP TABLE cms.pagina;
