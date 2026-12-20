-- Prueba de 02v_cms_marco_sitio (spec 84d). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con
-- db/ aplicado. Todo en una transacción que se revierte.

BEGIN;

INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('84d00000-0000-0000-0000-00000000000a', 'cms-marco-a', 'CMS Marco A', 'ACTIVO', 1);

-- Un sitio que se crea sin marco, como los anteriores a la migración, queda con '{}'.
INSERT INTO cms.sitio (id, tenant_id, producto_codigo, subdominio, color_primario, color_secundario, tipografia,
                       creado_en, creado_por, actualizado_en, actualizado_por) VALUES
  ('84d00000-0000-0000-0000-0000000005a1', '84d00000-0000-0000-0000-00000000000a', 'REST', 'marco-a-rest', '#c0392b', '#2c3e50', 'Roboto',
   now(), gen_random_uuid(), now(), gen_random_uuid());

DO $$ BEGIN
  IF (SELECT marco FROM cms.sitio WHERE id = '84d00000-0000-0000-0000-0000000005a1') IS DISTINCT FROM '{}'::jsonb THEN
    RAISE EXCEPTION 'Un sitio sin marco debía quedar con {}';
  END IF;
END $$;

UPDATE cms.sitio SET marco = '{"nombre":"Pollería Don Lucho"}' WHERE id = '84d00000-0000-0000-0000-0000000005a1';

DO $$ BEGIN
  BEGIN
    UPDATE cms.sitio SET marco = '[]' WHERE id = '84d00000-0000-0000-0000-0000000005a1';
    RAISE EXCEPTION 'no falló';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE cms.sitio SET marco = NULL WHERE id = '84d00000-0000-0000-0000-0000000005a1';
    RAISE EXCEPTION 'no falló';
  EXCEPTION WHEN not_null_violation THEN NULL;
  END;
END $$;

ROLLBACK;
