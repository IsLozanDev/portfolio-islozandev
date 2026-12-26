-- Prueba de 02x_aud_arco_cancelacion (spec 68). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra y evalúa con aud_cancelacion_test_app, sin BYPASSRLS y con los mismos privilegios que la
-- aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_cancelacion_test_app') THEN
    CREATE ROLE aud_cancelacion_test_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_cancelacion_test_sin_permiso') THEN
    CREATE ROLE aud_cancelacion_test_sin_permiso NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA aud TO aud_cancelacion_test_app, aud_cancelacion_test_sin_permiso;
GRANT SELECT, INSERT, UPDATE ON aud.solicitud_arco, aud.cancelacion_arco TO aud_cancelacion_test_app;

CREATE SCHEMA aud_cancelacion_test;
CREATE FUNCTION aud_cancelacion_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA aud_cancelacion_test TO aud_cancelacion_test_app, aud_cancelacion_test_sin_permiso;

SET ROLE aud_cancelacion_test_app;
SELECT set_config('app.tenant_id', '68000000-0000-0000-0000-00000000000a', false);

-- ---------------------------------------------------------------------
-- Tenant A: una CANCELACION decidida PROCEDE, EN_EJECUCION.
-- ---------------------------------------------------------------------
INSERT INTO aud.solicitud_arco (id, tenant_id, numero, derecho, descripcion, canal, titular_tipo_documento, titular_numero_documento,
                                titular_nombre, titular_correo, documento_archivo_id, estado, recibida_en, plazo_dias_habiles,
                                vence_en, alerta_50_en, alerta_80_en, registrada_por, decision, fundamento) VALUES
  ('68000000-0000-0000-0000-0000000000e1', '68000000-0000-0000-0000-00000000000a', 'ARCO-2026-00001', 'CANCELACION',
   'Quiero que borren mis datos personales', 'CORREO', 'DNI', '45678912', 'Juana Quispe', 'juana@correo.pe', gen_random_uuid(),
   'EN_EJECUCION', '2026-10-12', 10, '2026-10-24', '2026-10-17', '2026-10-21', gen_random_uuid(),
   'PROCEDE', 'El titular acreditó su identidad y no hay obligación que impida cancelar');

-- Una fila por ejecutor; el detalle es un objeto; la fecha va con un resultado final y solo con él.
INSERT INTO aud.cancelacion_arco (solicitud_id, ejecutor, tenant_id, resultado, detalle, ejecutado_en, intentos) VALUES
  ('68000000-0000-0000-0000-0000000000e1', 'PER', '68000000-0000-0000-0000-00000000000a', 'ANONIMIZADO', '{"contactos":2,"direcciones":1}', now(), 1),
  ('68000000-0000-0000-0000-0000000000e1', 'FE', '68000000-0000-0000-0000-00000000000a', 'BLOQUEADO_LEGAL', '{"comprobantes":3}', now(), 1),
  ('68000000-0000-0000-0000-0000000000e1', 'NOT', '68000000-0000-0000-0000-00000000000a', 'ERROR', NULL, NULL, 1);

SELECT aud_cancelacion_test.debe_fallar($$
  UPDATE aud.cancelacion_arco SET resultado = 'BORRADO' WHERE ejecutor = 'NOT'$$, '23514', 'resultado desconocido');
SELECT aud_cancelacion_test.debe_fallar($$
  UPDATE aud.cancelacion_arco SET resultado = 'SIN_DATOS' WHERE ejecutor = 'NOT'$$, '23514', 'resultado final sin fecha');
SELECT aud_cancelacion_test.debe_fallar($$
  UPDATE aud.cancelacion_arco SET ejecutado_en = now() WHERE ejecutor = 'NOT'$$, '23514', 'ERROR con fecha');
SELECT aud_cancelacion_test.debe_fallar($$
  UPDATE aud.cancelacion_arco SET detalle = '[1,2]' WHERE ejecutor = 'PER'$$, '23514', 'detalle que no es un objeto');
SELECT aud_cancelacion_test.debe_fallar($$
  UPDATE aud.cancelacion_arco SET intentos = -1 WHERE ejecutor = 'NOT'$$, '23514', 'intentos negativos');
SELECT aud_cancelacion_test.debe_fallar($$
  INSERT INTO aud.cancelacion_arco (solicitud_id, ejecutor, tenant_id, resultado)
  VALUES ('68000000-0000-0000-0000-0000000000e1', 'rest', '68000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '23514', 'código de ejecutor en minúsculas');
SELECT aud_cancelacion_test.debe_fallar($$
  INSERT INTO aud.cancelacion_arco (solicitud_id, ejecutor, tenant_id, resultado)
  VALUES ('68000000-0000-0000-0000-0000000000e1', 'PER', '68000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '23505', 'segunda fila del mismo ejecutor');
SELECT aud_cancelacion_test.debe_fallar($$
  INSERT INTO aud.cancelacion_arco (solicitud_id, ejecutor, tenant_id, resultado)
  VALUES (gen_random_uuid(), 'PER', '68000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '23503', 'resultado de una solicitud que no existe');
SELECT aud_cancelacion_test.debe_fallar($$DELETE FROM aud.cancelacion_arco$$, '42501', 'DELETE de un resultado');
SELECT aud_cancelacion_test.debe_fallar($$TRUNCATE aud.cancelacion_arco$$, '42501', 'TRUNCATE de los resultados');

-- El reintento del fallido entra como UPDATE.
UPDATE aud.cancelacion_arco SET resultado = 'ANONIMIZADO', detalle = '{"mensajes":2}', ejecutado_en = now(), intentos = intentos + 1
 WHERE solicitud_id = '68000000-0000-0000-0000-0000000000e1' AND ejecutor = 'NOT';

-- ---------------------------------------------------------------------
-- Tenant B: no ve ni cambia los resultados de A y no inserta con el tenant de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '68000000-0000-0000-0000-00000000000b', false);
DO $$
DECLARE filas int;
BEGIN
  IF EXISTS (SELECT 1 FROM aud.cancelacion_arco) THEN RAISE EXCEPTION 'B no debía ver resultados de A'; END IF;
  UPDATE aud.cancelacion_arco SET intentos = 9;
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía cambiar resultados de A'; END IF;
END $$;
SELECT aud_cancelacion_test.debe_fallar($$
  INSERT INTO aud.cancelacion_arco (solicitud_id, ejecutor, tenant_id, resultado)
  VALUES ('68000000-0000-0000-0000-0000000000e1', 'REST', '68000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '42501', 'B inserta un resultado con el tenant de A');

-- Solo el rol de la aplicación lee los resultados.
SET ROLE aud_cancelacion_test_sin_permiso;
SELECT aud_cancelacion_test.debe_fallar($$SELECT 1 FROM aud.cancelacion_arco$$, '42501', 'lectura de resultados sin privilegio');

RESET ROLE;

-- Plantilla base: sin tenant, versión 1, activa, no personalizable, con un ejemplo por variable y sin datos del titular.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM ntf.plantilla
                  WHERE id = '68000000-0000-0000-0000-000000000001' AND tenant_id IS NULL AND codigo = 'ARCO_CANCELACION_EJECUTADA'
                    AND version = 1 AND activa AND NOT personalizable AND idioma = 'es' AND canal = 'CORREO') THEN
    RAISE EXCEPTION 'debía existir la plantilla base ARCO_CANCELACION_EJECUTADA';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '68000000-0000-0000-0000-000000000001')
     <> '["fundamento","numero","resultado","sistemas"]'::jsonb THEN
    RAISE EXCEPTION 'ARCO_CANCELACION_EJECUTADA debía declarar fundamento, numero, resultado y sistemas';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla, jsonb_array_elements(variables) variable
              WHERE id = '68000000-0000-0000-0000-000000000001' AND NOT variable ? 'ejemplo') THEN
    RAISE EXCEPTION 'cada variable debía declarar su ejemplo';
  END IF;
END $$;

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) AND has_table_privilege(rol, 'aud.cancelacion_arco', 'SELECT') THEN
      RAISE EXCEPTION '% no debía acceder a los resultados de cancelación', rol;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
