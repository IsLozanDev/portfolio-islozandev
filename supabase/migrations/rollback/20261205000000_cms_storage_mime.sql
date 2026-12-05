-- Deja el bucket con los MIME de 20261118000000_arc_storage. Los objetos SVG o ICO ya subidos se conservan: Storage
-- solo valida el MIME al subir.
UPDATE storage.buckets
   SET allowed_mime_types = array_remove(array_remove(array_remove(allowed_mime_types,
         'image/svg+xml'), 'image/x-icon'), 'image/vnd.microsoft.icon')
 WHERE id = 'archivos';
