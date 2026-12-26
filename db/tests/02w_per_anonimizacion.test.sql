-- Prueba de 02w_per_anonimizacion (spec 68). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra y evalúa con per_anonimizacion_test_app, sin BYPASSRLS y con los mismos privilegios que la
-- aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'per_anonimizacion_test_app') THEN
    CREATE ROLE per_anonimizacion_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA per TO per_anonimizacion_test_app;
GRANT SELECT, INSERT, UPDATE ON per.persona, per.texto_finalidad, per.consentimiento TO per_anonimizacion_test_app;

CREATE SCHEMA per_anonimizacion_test;
CREATE FUNCTION per_anonimizacion_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA per_anonimizacion_test TO per_anonimizacion_test_app;

SET ROLE per_anonimizacion_test_app;
SELECT set_config('app.tenant_id', '68000000-0000-0000-0000-00000000000a', false);

-- ---------------------------------------------------------------------
-- Juana y Rosa con DNI, y Juana con un consentimiento de promociones vigente.
-- ---------------------------------------------------------------------
INSERT INTO per.persona (id, tenant_id, tipo_persona, tipo_documento, numero_documento, nombres, apellido_paterno, apellido_materno) VALUES
  ('68000000-0000-0000-0000-0000000000a1', '68000000-0000-0000-0000-00000000000a', 'NATURAL', 'DNI', '45781236', 'Juana', 'Quispe', 'Mamani'),
  ('68000000-0000-0000-0000-0000000000a2', '68000000-0000-0000-0000-00000000000a', 'NATURAL', 'DNI', '45781237', 'Rosa', 'Quispe', NULL);
INSERT INTO per.texto_finalidad (id, tenant_id, finalidad, version, texto, publicado_por) VALUES
  ('68000000-0000-0000-0000-0000000000b1', '68000000-0000-0000-0000-00000000000a', 'PROMOCIONES', 'v1',
   'Acepto recibir promociones por correo y WhatsApp', gen_random_uuid());
INSERT INTO per.consentimiento (id, tenant_id, persona_id, finalidad, decision, version_texto, canal, accion_expresa, registrado_por) VALUES
  ('68000000-0000-0000-0000-0000000000c1', '68000000-0000-0000-0000-00000000000a', '68000000-0000-0000-0000-0000000000a1',
   'PROMOCIONES', 'ACEPTA', 'v1', 'WEB', true, gen_random_uuid());

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM per.persona WHERE anonimizada_en IS NOT NULL) THEN
    RAISE EXCEPTION 'una persona nueva no debía nacer anonimizada';
  END IF;
END $$;

-- Una persona anonimizada está inactiva.
SELECT per_anonimizacion_test.debe_fallar($$
  UPDATE per.persona SET anonimizada_en = now() WHERE id = '68000000-0000-0000-0000-0000000000a1'$$,
  '23514', 'anonimizada y activa');

-- Lo que hace la aplicación sí entra: dos anonimizadas, cada una con su documento derivado del id, no chocan en la
-- unicidad del documento; un tercer documento igual a uno de reemplazo sí choca.
UPDATE per.persona
   SET nombres = 'ANONIMIZADO', apellido_paterno = 'ANONIMIZADO', apellido_materno = NULL,
       numero_documento = 'X' || right(replace(id::text, '-', ''), 11), activo = false, anonimizada_en = now(), version = version + 1
 WHERE id IN ('68000000-0000-0000-0000-0000000000a1', '68000000-0000-0000-0000-0000000000a2');
DO $$ BEGIN
  IF (SELECT count(DISTINCT numero_documento) FROM per.persona WHERE anonimizada_en IS NOT NULL) <> 2 THEN
    RAISE EXCEPTION 'cada persona anonimizada debía quedar con su propio documento';
  END IF;
END $$;
SELECT per_anonimizacion_test.debe_fallar($$
  INSERT INTO per.persona (id, tenant_id, tipo_persona, tipo_documento, numero_documento, nombres, apellido_paterno)
  VALUES (gen_random_uuid(), '68000000-0000-0000-0000-00000000000a', 'NATURAL', 'DNI', 'X0000000000a1', 'Pedro', 'Mamani')$$,
  '22001', 'documento de reemplazo de más de 12 caracteres');
SELECT per_anonimizacion_test.debe_fallar($$
  INSERT INTO per.persona (id, tenant_id, tipo_persona, tipo_documento, numero_documento, nombres, apellido_paterno)
  VALUES (gen_random_uuid(), '68000000-0000-0000-0000-00000000000a', 'NATURAL', 'DNI', 'X000000000a1', 'Pedro', 'Mamani')$$,
  '23505', 'documento igual al de una persona anonimizada');

-- ---------------------------------------------------------------------
-- Canal ARCO: vale para revocar, no para otorgar.
-- ---------------------------------------------------------------------
SELECT per_anonimizacion_test.debe_fallar($$
  INSERT INTO per.consentimiento (id, tenant_id, persona_id, finalidad, decision, version_texto, canal, accion_expresa, registrado_por)
  VALUES (gen_random_uuid(), '68000000-0000-0000-0000-00000000000a', '68000000-0000-0000-0000-0000000000a2',
          'PROMOCIONES', 'ACEPTA', 'v1', 'ARCO', true, gen_random_uuid())$$,
  '23514', 'otorgar por el canal ARCO');
SELECT per_anonimizacion_test.debe_fallar($$
  UPDATE per.consentimiento SET revocado_en = now(), revocado_por = gen_random_uuid(), canal_revocacion = 'CORREO'
   WHERE id = '68000000-0000-0000-0000-0000000000c1'$$,
  '23514', 'revocar por un canal desconocido');
UPDATE per.consentimiento SET revocado_en = now(), revocado_por = gen_random_uuid(), canal_revocacion = 'ARCO'
 WHERE id = '68000000-0000-0000-0000-0000000000c1';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM per.consentimiento WHERE id = '68000000-0000-0000-0000-0000000000c1' AND canal_revocacion = 'ARCO') THEN
    RAISE EXCEPTION 'el consentimiento debía quedar revocado por ARCO';
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
