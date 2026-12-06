-- Deja la base como antes de 02m_cms: el esquema cms no existía y arc no tenía CMS_LOGO ni CMS_FAVICON. Se niega si
-- hay archivos de esas categorías: borrarlas los dejaría huérfanos. En un DO para que el NO FORCE (el dueño ve las
-- filas de todos los tenants) no quede si se corta. El rol org_lector no se borra: es del clúster.
DO $$
BEGIN
  ALTER TABLE arc.archivo NO FORCE ROW LEVEL SECURITY;
  IF EXISTS (SELECT 1 FROM arc.archivo WHERE categoria IN ('CMS_LOGO', 'CMS_FAVICON')) THEN
    RAISE EXCEPTION 'Hay archivos CMS_LOGO o CMS_FAVICON: bórralos (y sus objetos en Storage) antes de revertir 02m_cms'
      USING ERRCODE = 'object_in_use';
  END IF;
  ALTER TABLE arc.archivo FORCE ROW LEVEL SECURITY;

  EXECUTE format('GRANT DELETE ON arc.categoria TO %I', current_user);
  DELETE FROM arc.categoria WHERE codigo IN ('CMS_LOGO', 'CMS_FAVICON');
  EXECUTE format('REVOKE DELETE ON arc.categoria FROM %I', current_user);
END
$$;

DROP FUNCTION cms.subdominio_ocupado(text);
DROP FUNCTION cms.dominios_por_verificar();
DROP FUNCTION cms.sitio_por_host(text);
DROP TABLE cms.dominio;
DROP TABLE cms.sitio;
DROP SCHEMA cms;
