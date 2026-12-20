-- 02v · CMS TR-CMS: marco del sitio, la cabecera y el pie que se muestran en todas las páginas (spec 84d). PostgreSQL 16.
-- Reversible: rollback/02v_cms_marco_sitio.sql.
-- Un solo jsonb: se lee y se escribe siempre entero, con el sitio. Lo valida la aplicación; aquí solo que sea un objeto.
-- Los sitios existentes quedan con '{}' (sin configurar). Hereda la RLS y los privilegios de cms.sitio.

ALTER TABLE cms.sitio
  ADD COLUMN marco jsonb NOT NULL DEFAULT '{}'::jsonb CONSTRAINT sitio_marco_objeto CHECK (jsonb_typeof(marco) = 'object');
