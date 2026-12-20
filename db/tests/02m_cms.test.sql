-- Prueba de 02m_cms (spec 83). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con db/
-- aplicado. Siembra como superusuario y evalúa con cms_test_app, sin BYPASSRLS y con los mismos privilegios que la
-- aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cms_test_app') THEN
    CREATE ROLE cms_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA cms TO cms_test_app;
GRANT SELECT, INSERT, UPDATE ON cms.sitio, cms.dominio TO cms_test_app;
GRANT EXECUTE ON FUNCTION cms.sitio_por_host(text), cms.dominios_por_verificar(), cms.subdominio_ocupado(text) TO cms_test_app;

-- ---------------------------------------------------------------------
-- Categorías de ARC para logo y favicon.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF (SELECT tamano_max_bytes FROM arc.categoria WHERE codigo = 'CMS_LOGO') IS DISTINCT FROM 1048576
     OR (SELECT mimes_permitidos FROM arc.categoria WHERE codigo = 'CMS_LOGO') IS DISTINCT FROM ARRAY['image/svg+xml', 'image/png'] THEN
    RAISE EXCEPTION 'CMS_LOGO debía admitir SVG y PNG hasta 1 MB';
  END IF;
  IF (SELECT tamano_max_bytes FROM arc.categoria WHERE codigo = 'CMS_FAVICON') IS DISTINCT FROM 262144
     OR NOT (SELECT mimes_permitidos @> ARRAY['image/png', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/svg+xml']
               FROM arc.categoria WHERE codigo = 'CMS_FAVICON') THEN
    RAISE EXCEPTION 'CMS_FAVICON debía admitir PNG, ICO y SVG hasta 256 KB';
  END IF;
  IF EXISTS (SELECT 1 FROM arc.categoria WHERE codigo IN ('CMS_LOGO', 'CMS_FAVICON') AND sensible) THEN
    RAISE EXCEPTION 'las categorías del CMS no son sensibles';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Dos tenants con un sitio cada uno. A: subdominio ACTIVO y dominio propio PENDIENTE_DNS. B: subdominio ACTIVO,
-- un dominio propio en ERROR, otro RETIRADO y un sitio inactivo con su subdominio ACTIVO.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('83000000-0000-0000-0000-00000000000a', 'cms-a', 'CMS A', 'ACTIVO', 1),
  ('83000000-0000-0000-0000-00000000000b', 'cms-b', 'CMS B', 'ACTIVO', 1);

INSERT INTO cms.sitio (id, tenant_id, producto_codigo, subdominio, color_primario, color_secundario, tipografia, activo,
                       creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('83000000-0000-0000-0000-0000000005a1', '83000000-0000-0000-0000-00000000000a', 'REST', 'donlucho', '#c0392b', '#2c3e50', 'Roboto', true,
   now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('83000000-0000-0000-0000-0000000005b1', '83000000-0000-0000-0000-00000000000b', 'REST', 'lacasona', '#1e8449', '#145a32', 'Inter', true,
   now(), gen_random_uuid(), now(), gen_random_uuid()),
  ('83000000-0000-0000-0000-0000000005b2', '83000000-0000-0000-0000-00000000000b', 'PSI', 'consultorio', '#1e8449', '#145a32', 'Lato', false,
   now(), gen_random_uuid(), now(), gen_random_uuid());

INSERT INTO cms.dominio (id, tenant_id, sitio_id, host, tipo, estado, verificacion_desde, creado_en, actualizado_en) VALUES
  ('83000000-0000-0000-0000-00000000d0a1', '83000000-0000-0000-0000-00000000000a', '83000000-0000-0000-0000-0000000005a1',
   'donlucho.sazonpos.pe', 'SUBDOMINIO', 'ACTIVO', NULL, now(), now()),
  ('83000000-0000-0000-0000-00000000d0a2', '83000000-0000-0000-0000-00000000000a', '83000000-0000-0000-0000-0000000005a1',
   'www.polleriadonlucho.pe', 'PROPIO', 'PENDIENTE_DNS', now(), now(), now()),
  ('83000000-0000-0000-0000-00000000d0b1', '83000000-0000-0000-0000-00000000000b', '83000000-0000-0000-0000-0000000005b1',
   'lacasona.sazonpos.pe', 'SUBDOMINIO', 'ACTIVO', NULL, now(), now()),
  ('83000000-0000-0000-0000-00000000d0b2', '83000000-0000-0000-0000-00000000000b', '83000000-0000-0000-0000-0000000005b1',
   'www.lacasona.pe', 'PROPIO', 'ERROR', now() - interval '73 hours', now(), now()),
  ('83000000-0000-0000-0000-00000000d0b3', '83000000-0000-0000-0000-00000000000b', '83000000-0000-0000-0000-0000000005b1',
   'www.lacasona-vieja.pe', 'PROPIO', 'RETIRADO', NULL, now(), now()),
  ('83000000-0000-0000-0000-00000000d0b4', '83000000-0000-0000-0000-00000000000b', '83000000-0000-0000-0000-0000000005b2',
   'consultorio.psicoagenda.pe', 'SUBDOMINIO', 'ACTIVO', NULL, now(), now());

-- Los colores se guardan en minúsculas.
DO $$ BEGIN
  BEGIN
    UPDATE cms.sitio SET color_primario = '#C0392B' WHERE id = '83000000-0000-0000-0000-0000000005a1';
    RAISE EXCEPTION 'un color en mayúsculas debía rechazarse';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

SET ROLE cms_test_app;

-- ---------------------------------------------------------------------
-- RLS (TR-RNF-010): cada tenant ve solo sus sitios y dominios; sin tenant, nada.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '83000000-0000-0000-0000-00000000000a', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM cms.sitio) <> 1 OR (SELECT count(*) FROM cms.dominio) <> 2
     OR EXISTS (SELECT 1 FROM cms.sitio WHERE tenant_id <> '83000000-0000-0000-0000-00000000000a')
     OR EXISTS (SELECT 1 FROM cms.dominio WHERE tenant_id <> '83000000-0000-0000-0000-00000000000a') THEN
    RAISE EXCEPTION 'el tenant A debía ver solo su sitio y sus dos dominios';
  END IF;
  UPDATE cms.sitio SET tipografia = 'Lato' WHERE id = '83000000-0000-0000-0000-0000000005b1';
  IF FOUND THEN
    RAISE EXCEPTION 'el tenant A no debía modificar el sitio del tenant B';
  END IF;
END $$;

SELECT set_config('app.tenant_id', '83000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM cms.sitio) <> 2 OR (SELECT count(*) FROM cms.dominio) <> 4
     OR EXISTS (SELECT 1 FROM cms.dominio WHERE tenant_id <> '83000000-0000-0000-0000-00000000000b') THEN
    RAISE EXCEPTION 'el tenant B debía ver solo sus dos sitios y sus cuatro dominios';
  END IF;
END $$;

SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cms.sitio) OR EXISTS (SELECT 1 FROM cms.dominio) THEN
    RAISE EXCEPTION 'sin app.tenant_id no debía verse ningún sitio ni dominio';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- sitio_por_host: sin contexto de tenant, solo un dominio ACTIVO de un sitio activo, y siempre del tenant dueño.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF (SELECT tenant_id FROM cms.sitio_por_host('donlucho.sazonpos.pe')) IS DISTINCT FROM '83000000-0000-0000-0000-00000000000a'
     OR (SELECT sitio_id FROM cms.sitio_por_host('donlucho.sazonpos.pe')) IS DISTINCT FROM '83000000-0000-0000-0000-0000000005a1' THEN
    RAISE EXCEPTION 'donlucho.sazonpos.pe debía resolver al sitio del tenant A';
  END IF;
  IF (SELECT color_primario FROM cms.sitio_por_host('  DonLucho.SazonPos.pe ')) IS DISTINCT FROM '#c0392b' THEN
    RAISE EXCEPTION 'el host debía normalizarse a minúsculas y sin espacios, y traer la marca';
  END IF;
  IF (SELECT tenant_id FROM cms.sitio_por_host('lacasona.sazonpos.pe')) IS DISTINCT FROM '83000000-0000-0000-0000-00000000000b' THEN
    RAISE EXCEPTION 'lacasona.sazonpos.pe debía resolver al sitio del tenant B';
  END IF;
  IF EXISTS (SELECT 1 FROM cms.sitio_por_host('www.polleriadonlucho.pe'))
     OR EXISTS (SELECT 1 FROM cms.sitio_por_host('www.lacasona.pe'))
     OR EXISTS (SELECT 1 FROM cms.sitio_por_host('www.lacasona-vieja.pe'))
     OR EXISTS (SELECT 1 FROM cms.sitio_por_host('desconocido.sazonpos.pe')) THEN
    RAISE EXCEPTION 'un host PENDIENTE_DNS, ERROR, RETIRADO o desconocido no debía resolver';
  END IF;
  IF EXISTS (SELECT 1 FROM cms.sitio_por_host('consultorio.psicoagenda.pe')) THEN
    RAISE EXCEPTION 'el dominio ACTIVO de un sitio inactivo no debía resolver';
  END IF;
END $$;

-- Con el contexto de otro tenant, el host sigue resolviendo a su dueño.
SELECT set_config('app.tenant_id', '83000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF (SELECT tenant_id FROM cms.sitio_por_host('donlucho.sazonpos.pe')) IS DISTINCT FROM '83000000-0000-0000-0000-00000000000a' THEN
    RAISE EXCEPTION 'el host debía resolver al tenant dueño, no al del contexto';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- dominios_por_verificar: PENDIENTE_DNS y VERIFICADO de todos los tenants, sin contexto.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF (SELECT array_agg(id ORDER BY id) FROM cms.dominios_por_verificar() WHERE id::text LIKE '83000000-%')
     IS DISTINCT FROM ARRAY['83000000-0000-0000-0000-00000000d0a2']::uuid[] THEN
    RAISE EXCEPTION 'dominios_por_verificar debía devolver solo el dominio PENDIENTE_DNS';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- subdominio_ocupado: mira los sitios de todos los tenants, sin contexto.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF NOT cms.subdominio_ocupado('lacasona') OR NOT cms.subdominio_ocupado('donlucho') OR cms.subdominio_ocupado('libre') THEN
    RAISE EXCEPTION 'subdominio_ocupado debía ver los subdominios de todos los tenants';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Host único entre los vigentes: uno retirado se registra de nuevo; uno vigente, no. Un dominio propio vigente por sitio.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '83000000-0000-0000-0000-00000000000a', false);
DO $$ BEGIN
  BEGIN
    INSERT INTO cms.dominio (id, tenant_id, sitio_id, host, tipo, estado, verificacion_desde, creado_en, actualizado_en)
    VALUES (gen_random_uuid(), '83000000-0000-0000-0000-00000000000a', '83000000-0000-0000-0000-0000000005a1',
            'www.lacasona.pe', 'PROPIO', 'PENDIENTE_DNS', now(), now(), now());
    RAISE EXCEPTION 'un host vigente de otro sitio debía rechazarse';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO cms.dominio (id, tenant_id, sitio_id, host, tipo, estado, verificacion_desde, creado_en, actualizado_en)
    VALUES (gen_random_uuid(), '83000000-0000-0000-0000-00000000000a', '83000000-0000-0000-0000-0000000005a1',
            'www.otro-dominio.pe', 'PROPIO', 'PENDIENTE_DNS', now(), now(), now());
    RAISE EXCEPTION 'un segundo dominio propio vigente del mismo sitio debía rechazarse';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  UPDATE cms.dominio SET estado = 'RETIRADO' WHERE id = '83000000-0000-0000-0000-00000000d0a2';
  INSERT INTO cms.dominio (id, tenant_id, sitio_id, host, tipo, estado, verificacion_desde, creado_en, actualizado_en)
  VALUES (gen_random_uuid(), '83000000-0000-0000-0000-00000000000a', '83000000-0000-0000-0000-0000000005a1',
          'www.lacasona-vieja.pe', 'PROPIO', 'PENDIENTE_DNS', now(), now(), now());
END $$;

-- Subdominio único en toda la plataforma.
DO $$ BEGIN
  BEGIN
    INSERT INTO cms.sitio (id, tenant_id, producto_codigo, subdominio, color_primario, color_secundario, tipografia,
                           creado_en, creado_por, actualizado_en, actualizado_por)
    VALUES (gen_random_uuid(), '83000000-0000-0000-0000-00000000000a', 'PSI', 'lacasona', '#c0392b', '#2c3e50', 'Roboto',
            now(), gen_random_uuid(), now(), gen_random_uuid());
    RAISE EXCEPTION 'un subdominio usado por otro tenant debía rechazarse';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;

RESET ROLE;

-- ---------------------------------------------------------------------
-- Sin borrado: sitio y dominio no tienen política de DELETE (las páginas de 02u_cms_paginas sí, acotada).
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'cms' AND tablename IN ('sitio', 'dominio') AND cmd IN ('DELETE', 'ALL')) THEN
    RAISE EXCEPTION 'cms.sitio y cms.dominio no debían tener políticas de DELETE';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Regla 8: ni PUBLIC, ni anon, ni authenticated leen cms ni ejecutan sus funciones.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  rol text;
  objeto text;
  funcion text;
BEGIN
  IF has_schema_privilege('public', 'cms', 'USAGE') THEN
    RAISE EXCEPTION 'PUBLIC no debía tener USAGE en cms';
  END IF;
  FOREACH funcion IN ARRAY ARRAY['cms.sitio_por_host(text)', 'cms.dominios_por_verificar()', 'cms.subdominio_ocupado(text)'] LOOP
    IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
                WHERE p.oid = funcion::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
      RAISE EXCEPTION 'PUBLIC no debía ejecutar %', funcion;
    END IF;
  END LOOP;
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    IF has_schema_privilege(rol, 'cms', 'USAGE') THEN
      RAISE EXCEPTION '% no debía tener USAGE en cms', rol;
    END IF;
    FOREACH objeto IN ARRAY ARRAY['cms.sitio', 'cms.dominio'] LOOP
      IF has_table_privilege(rol, objeto, 'SELECT') OR has_table_privilege(rol, objeto, 'INSERT')
         OR has_table_privilege(rol, objeto, 'UPDATE') OR has_table_privilege(rol, objeto, 'DELETE') THEN
        RAISE EXCEPTION '% no debía tener acceso a %', rol, objeto;
      END IF;
    END LOOP;
    FOREACH funcion IN ARRAY ARRAY['cms.sitio_por_host(text)', 'cms.dominios_por_verificar()', 'cms.subdominio_ocupado(text)'] LOOP
      IF has_function_privilege(rol, funcion, 'EXECUTE') THEN
        RAISE EXCEPTION '% no debía ejecutar %', rol, funcion;
      END IF;
    END LOOP;
  END LOOP;
END $$;

ROLLBACK;
