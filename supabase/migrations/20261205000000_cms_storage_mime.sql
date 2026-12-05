-- Cms · Suma al bucket de TR-ARC los MIME del logo y el favicon del sitio (spec 83): SVG e ICO.
-- Reversible: rollback/20261205000000_cms_storage_mime.sql. Las categorías CMS_LOGO y CMS_FAVICON están en db/02m_cms.sql.
-- La lista del bucket sigue siendo la unión de las categorías; el límite por categoría lo aplican la api y el worker.
UPDATE storage.buckets
   SET allowed_mime_types = allowed_mime_types || ARRAY['image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon']
 WHERE id = 'archivos';
