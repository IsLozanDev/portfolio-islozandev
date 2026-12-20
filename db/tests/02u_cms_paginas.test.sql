-- Prueba de 02u_cms_paginas (spec 84). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con db/
-- aplicado. Siembra el tenant y el sitio como superusuario y evalúa con cms_paginas_test_app, sin BYPASSRLS y con los
-- mismos privilegios que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cms_paginas_test_app') THEN
    CREATE ROLE cms_paginas_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA cms TO cms_paginas_test_app;
GRANT SELECT ON cms.sitio TO cms_paginas_test_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON cms.pagina, cms.version_pagina TO cms_paginas_test_app;

CREATE SCHEMA cms_paginas_test;
CREATE FUNCTION cms_paginas_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE sentencia;
  RAISE EXCEPTION 'no falló';
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE <> esperado THEN
    RAISE EXCEPTION '%: se esperaba % y llegó % (%)', caso, esperado, SQLSTATE, SQLERRM;
  END IF;
END
$$;
GRANT USAGE ON SCHEMA cms_paginas_test TO cms_paginas_test_app;

-- ---------------------------------------------------------------------
-- Categoría de ARC para las imágenes de los bloques.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF (SELECT tamano_max_bytes FROM arc.categoria WHERE codigo = 'CMS_IMAGEN') IS DISTINCT FROM 2097152
     OR (SELECT mimes_permitidos FROM arc.categoria WHERE codigo = 'CMS_IMAGEN') IS DISTINCT FROM ARRAY['image/jpeg', 'image/png', 'image/webp']
     OR (SELECT sensible FROM arc.categoria WHERE codigo = 'CMS_IMAGEN') THEN
    RAISE EXCEPTION 'CMS_IMAGEN debía admitir JPEG, PNG y WebP hasta 2 MB y no ser sensible';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Dos tenants. A con dos sitios; B con uno.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('84000000-0000-0000-0000-00000000000a', 'cms-pag-a', 'CMS Páginas A', 'ACTIVO', 1),
  ('84000000-0000-0000-0000-00000000000b', 'cms-pag-b', 'CMS Páginas B', 'ACTIVO', 1);

INSERT INTO cms.sitio (id, tenant_id, producto_codigo, subdominio, color_primario, color_secundario, tipografia,
                       creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('84000000-0000-0000-0000-0000000005a1', '84000000-0000-0000-0000-00000000000a', 'REST', 'pag-a-rest', '#c0392b', '#2c3e50', 'Roboto',
   now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('84000000-0000-0000-0000-0000000005a2', '84000000-0000-0000-0000-00000000000a', 'PSI', 'pag-a-psi', '#c0392b', '#2c3e50', 'Roboto',
   now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('84000000-0000-0000-0000-0000000005b1', '84000000-0000-0000-0000-00000000000b', 'REST', 'pag-b-rest', '#1e8449', '#145a32', 'Inter',
   now(), gen_random_uuid(), now(), gen_random_uuid());

SET ROLE cms_paginas_test_app;

-- ---------------------------------------------------------------------
-- Tenant A: «inicio» publicada y portada (con una archivada y un borrador), y «contacto» nunca publicada.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '84000000-0000-0000-0000-00000000000a', false);

INSERT INTO cms.pagina (id, tenant_id, sitio_id, slug, estado, es_portada, version_publicada, primera_publicacion_en, publicada_en,
                        creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('84000000-0000-0000-0000-0000000000a1', '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000005a1', 'inicio',
   'PUBLICADA', true, 2, now(), now(), now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('84000000-0000-0000-0000-0000000000a2', '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000005a1', 'contacto',
   'BORRADOR', false, NULL, NULL, NULL, now(), gen_random_uuid(), now(), gen_random_uuid());

INSERT INTO cms.version_pagina (id, tenant_id, pagina_id, numero, estado, titulo, bloques,
                                creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('84000000-0000-0000-0000-00000000e0a1', '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a1', 1, 'ARCHIVADA',
   'Inicio', '[]', now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('84000000-0000-0000-0000-00000000e0a2', '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a1', 2, 'PUBLICADA',
   'Inicio', '[{"id":"b1","tipo":"texto","contenido":{"cuerpo":"Hola"}}]', now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('84000000-0000-0000-0000-00000000e0a3', '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a1', 3, 'BORRADOR',
   'Inicio nuevo', '[]', now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('84000000-0000-0000-0000-00000000e0a4', '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a2', 1, 'BORRADOR',
   'Contacto', '[]', now(), gen_random_uuid(), now(), gen_random_uuid());

-- El mismo slug en otro sitio del tenant pasa; repetido en un sitio falla.
INSERT INTO cms.pagina (id, tenant_id, sitio_id, slug, estado, creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('84000000-0000-0000-0000-0000000000a3', '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000005a2', 'contacto',
   'BORRADOR', now(), gen_random_uuid(), now(), gen_random_uuid());

SELECT cms_paginas_test.debe_fallar($$
  INSERT INTO cms.pagina (id, tenant_id, sitio_id, slug, estado, creado_en, creado_por, actualizado_en, actualizado_por)
  VALUES (gen_random_uuid(), '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000005a1', 'contacto',
          'BORRADOR', now(), gen_random_uuid(), now(), gen_random_uuid())$$, '23505', 'slug repetido en un sitio');

SELECT cms_paginas_test.debe_fallar($$
  INSERT INTO cms.pagina (id, tenant_id, sitio_id, slug, estado, creado_en, creado_por, actualizado_en, actualizado_por)
  VALUES (gen_random_uuid(), '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000005a1', 'Con Mayusculas',
          'BORRADOR', now(), gen_random_uuid(), now(), gen_random_uuid())$$, '23514', 'slug mal formado');

-- Una segunda portada del mismo sitio falla.
SELECT cms_paginas_test.debe_fallar($$
  UPDATE cms.pagina SET es_portada = true WHERE id = '84000000-0000-0000-0000-0000000000a2'$$, '23505', 'segunda portada');

-- Un segundo borrador o una segunda publicada de la misma página fallan.
SELECT cms_paginas_test.debe_fallar($$
  INSERT INTO cms.version_pagina (id, tenant_id, pagina_id, numero, estado, titulo, creado_en, creado_por, actualizado_en, actualizado_por)
  VALUES (gen_random_uuid(), '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a1', 4, 'BORRADOR',
          'Otro', now(), gen_random_uuid(), now(), gen_random_uuid())$$, '23505', 'segundo borrador');

SELECT cms_paginas_test.debe_fallar($$
  UPDATE cms.version_pagina SET estado = 'PUBLICADA' WHERE id = '84000000-0000-0000-0000-00000000e0a1'$$, '23505', 'segunda publicada');

-- Un número de versión repetido falla.
SELECT cms_paginas_test.debe_fallar($$
  INSERT INTO cms.version_pagina (id, tenant_id, pagina_id, numero, estado, titulo, creado_en, creado_por, actualizado_en, actualizado_por)
  VALUES (gen_random_uuid(), '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000000a2', 1, 'ARCHIVADA',
          'Otro', now(), gen_random_uuid(), now(), gen_random_uuid())$$, '23505', 'número repetido');

-- ---------------------------------------------------------------------
-- Borrado acotado: una página publicada alguna vez y una versión PUBLICADA no se borran. Una versión ARCHIVADA o un
-- BORRADOR sí; una página nunca publicada también, con sus versiones.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  DELETE FROM cms.pagina WHERE id = '84000000-0000-0000-0000-0000000000a1';
  IF FOUND THEN
    RAISE EXCEPTION 'una página publicada alguna vez no debía borrarse';
  END IF;
  DELETE FROM cms.version_pagina WHERE id = '84000000-0000-0000-0000-00000000e0a2';
  IF FOUND THEN
    RAISE EXCEPTION 'una versión PUBLICADA no debía borrarse';
  END IF;

  DELETE FROM cms.version_pagina WHERE id = '84000000-0000-0000-0000-00000000e0a1';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'una versión ARCHIVADA debía poder borrarse';
  END IF;
  DELETE FROM cms.version_pagina WHERE id = '84000000-0000-0000-0000-00000000e0a3';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'un BORRADOR debía poder borrarse';
  END IF;

  DELETE FROM cms.pagina WHERE id = '84000000-0000-0000-0000-0000000000a2';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'una página nunca publicada debía poder borrarse';
  END IF;
  IF EXISTS (SELECT 1 FROM cms.version_pagina WHERE pagina_id = '84000000-0000-0000-0000-0000000000a2') THEN
    RAISE EXCEPTION 'borrar la página debía borrar sus versiones';
  END IF;
END $$;

-- TRUNCATE no se concede.
SELECT cms_paginas_test.debe_fallar($$TRUNCATE cms.version_pagina$$, '42501', 'TRUNCATE de versiones');

-- ---------------------------------------------------------------------
-- RLS (TR-RNF-010): el tenant B no ve ni toca las páginas ni las versiones de A; sin tenant, nada.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '84000000-0000-0000-0000-00000000000b', false);

INSERT INTO cms.pagina (id, tenant_id, sitio_id, slug, estado, creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('84000000-0000-0000-0000-0000000000b1', '84000000-0000-0000-0000-00000000000b', '84000000-0000-0000-0000-0000000005b1', 'inicio',
   'BORRADOR', now(), gen_random_uuid(), now(), gen_random_uuid());
INSERT INTO cms.version_pagina (id, tenant_id, pagina_id, numero, estado, titulo, creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('84000000-0000-0000-0000-00000000e0b1', '84000000-0000-0000-0000-00000000000b', '84000000-0000-0000-0000-0000000000b1', 1, 'BORRADOR',
   'Inicio', now(), gen_random_uuid(), now(), gen_random_uuid());

DO $$ BEGIN
  IF (SELECT count(*) FROM cms.pagina) <> 1 OR (SELECT count(*) FROM cms.version_pagina) <> 1
     OR EXISTS (SELECT 1 FROM cms.pagina WHERE tenant_id <> '84000000-0000-0000-0000-00000000000b')
     OR EXISTS (SELECT 1 FROM cms.version_pagina WHERE tenant_id <> '84000000-0000-0000-0000-00000000000b') THEN
    RAISE EXCEPTION 'el tenant B debía ver solo su página y su versión';
  END IF;
  UPDATE cms.pagina SET estado = 'DESPUBLICADA' WHERE id = '84000000-0000-0000-0000-0000000000a1';
  IF FOUND THEN
    RAISE EXCEPTION 'el tenant B no debía modificar una página del tenant A';
  END IF;
  DELETE FROM cms.pagina WHERE id = '84000000-0000-0000-0000-0000000000a3';
  IF FOUND THEN
    RAISE EXCEPTION 'el tenant B no debía borrar una página del tenant A';
  END IF;
END $$;

SELECT cms_paginas_test.debe_fallar($$
  INSERT INTO cms.pagina (id, tenant_id, sitio_id, slug, estado, creado_en, creado_por, actualizado_en, actualizado_por)
  VALUES (gen_random_uuid(), '84000000-0000-0000-0000-00000000000a', '84000000-0000-0000-0000-0000000005a1', 'intrusa',
          'BORRADOR', now(), gen_random_uuid(), now(), gen_random_uuid())$$, '42501', 'insertar en otro tenant');

SELECT set_config('app.tenant_id', '84000000-0000-0000-0000-00000000000a', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM cms.pagina) <> 2 OR (SELECT count(*) FROM cms.version_pagina) <> 1
     OR EXISTS (SELECT 1 FROM cms.pagina WHERE tenant_id <> '84000000-0000-0000-0000-00000000000a') THEN
    RAISE EXCEPTION 'el tenant A debía ver solo sus dos páginas y su versión publicada';
  END IF;
END $$;

SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cms.pagina) OR EXISTS (SELECT 1 FROM cms.version_pagina) THEN
    RAISE EXCEPTION 'sin app.tenant_id no debía verse ninguna página ni versión';
  END IF;
END $$;

RESET ROLE;

-- ---------------------------------------------------------------------
-- Regla 8: ni PUBLIC, ni anon, ni authenticated leen las tablas.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  rol text;
  objeto text;
BEGIN
  FOREACH objeto IN ARRAY ARRAY['cms.pagina', 'cms.version_pagina'] LOOP
    IF has_table_privilege('public', objeto, 'SELECT') THEN
      RAISE EXCEPTION 'PUBLIC no debía leer %', objeto;
    END IF;
  END LOOP;
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    FOREACH objeto IN ARRAY ARRAY['cms.pagina', 'cms.version_pagina'] LOOP
      IF has_table_privilege(rol, objeto, 'SELECT') OR has_table_privilege(rol, objeto, 'INSERT')
         OR has_table_privilege(rol, objeto, 'UPDATE') OR has_table_privilege(rol, objeto, 'DELETE') THEN
        RAISE EXCEPTION '% no debía tener acceso a %', rol, objeto;
      END IF;
    END LOOP;
  END LOOP;
END $$;

ROLLBACK;
