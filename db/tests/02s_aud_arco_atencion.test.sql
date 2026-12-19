-- Prueba de 02s_aud_arco_atencion (spec 65). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra y evalúa con aud_atencion_test_app, sin BYPASSRLS y con los mismos privilegios que la
-- aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_atencion_test_app') THEN
    CREATE ROLE aud_atencion_test_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_atencion_test_sin_permiso') THEN
    CREATE ROLE aud_atencion_test_sin_permiso NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA aud TO aud_atencion_test_app, aud_atencion_test_sin_permiso;
GRANT SELECT, INSERT, UPDATE ON aud.solicitud_arco, aud.aporte_arco TO aud_atencion_test_app;
GRANT SELECT, INSERT, DELETE ON aud.alerta_arco TO aud_atencion_test_app;
GRANT EXECUTE ON FUNCTION aud.arco_por_alertar(date, integer) TO aud_atencion_test_app;

CREATE SCHEMA aud_atencion_test;
CREATE FUNCTION aud_atencion_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA aud_atencion_test TO aud_atencion_test_app, aud_atencion_test_sin_permiso;

SET ROLE aud_atencion_test_app;
SELECT set_config('app.tenant_id', '65000000-0000-0000-0000-00000000000a', false);

-- ---------------------------------------------------------------------
-- Tenant A: un ACCESO EN_ATENCION con el 50 % ya alertado y una RECTIFICACION EN_ATENCION. Nacen sin nada de la
-- atención: las columnas nuevas son nulas y `prorrogada`, falsa.
-- ---------------------------------------------------------------------
INSERT INTO aud.solicitud_arco (id, tenant_id, numero, derecho, descripcion, canal, titular_tipo_documento, titular_numero_documento,
                                titular_nombre, titular_correo, documento_archivo_id, estado, recibida_en, plazo_dias_habiles,
                                vence_en, alerta_50_en, alerta_80_en, registrada_por) VALUES
  ('65000000-0000-0000-0000-0000000000e1', '65000000-0000-0000-0000-00000000000a', 'ARCO-2026-00001', 'ACCESO',
   'Quiero saber qué datos míos guardan', 'CORREO', 'DNI', '45678912', 'Juana Quispe', 'juana@correo.pe', gen_random_uuid(),
   'EN_ATENCION', '2026-10-12', 20, '2026-11-07', '2026-10-24', '2026-11-02', gen_random_uuid()),
  ('65000000-0000-0000-0000-0000000000e2', '65000000-0000-0000-0000-00000000000a', 'ARCO-2026-00002', 'RECTIFICACION',
   'Corrijan mi dirección de entrega', 'PRESENCIAL', 'CE', '001234567', 'Pedro Mamani', NULL, gen_random_uuid(),
   'EN_ATENCION', '2026-10-12', 10, '2026-10-24', '2026-10-17', '2026-10-21', gen_random_uuid());
INSERT INTO aud.alerta_arco (solicitud_id, umbral, emitida_en, tenant_id) VALUES
  ('65000000-0000-0000-0000-0000000000e1', 50, '2026-10-24 12:00-05', '65000000-0000-0000-0000-00000000000a');

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.solicitud_arco
              WHERE prorrogada OR num_nonnulls(atencion_iniciada_en, decision, fundamento, decidida_en, decidida_por, ejecutada_en,
                                               prorroga_justificacion, prorrogada_en, vence_original_en, respondida_en,
                                               compilado_archivo_id) > 0) THEN
    RAISE EXCEPTION 'una solicitud recién registrada no debía traer nada de la atención';
  END IF;
END $$;

-- CHECK de la decisión, la prórroga y la respuesta.
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET decision = 'APROBADA', fundamento = 'Se verificó la identidad del titular'
   WHERE id = '65000000-0000-0000-0000-0000000000e1'$$, '23514', 'decisión desconocida');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET decision = 'PROCEDE' WHERE id = '65000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'decisión sin fundamento');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET fundamento = 'Se verificó la identidad del titular' WHERE id = '65000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'fundamento sin decisión');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET decision = 'PROCEDE', fundamento = '   muy corto          ' WHERE id = '65000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'fundamento de menos de 20 caracteres');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET prorrogada = true, vence_original_en = vence_en WHERE id = '65000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'prórroga sin justificación');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET prorrogada = true, prorroga_justificacion = 'El producto tardó en aportar los datos'
   WHERE id = '65000000-0000-0000-0000-0000000000e1'$$, '23514', 'prórroga sin el vencimiento original');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET prorroga_justificacion = 'corta' WHERE id = '65000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'justificación de menos de 20 caracteres');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET estado = 'RESPONDIDA', decision = 'PROCEDE', fundamento = 'Se verificó la identidad del titular'
   WHERE id = '65000000-0000-0000-0000-0000000000e1'$$, '23514', 'RESPONDIDA sin respondida_en');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET estado = 'IMPROCEDENTE', respondida_en = '2026-10-26' WHERE id = '65000000-0000-0000-0000-0000000000e2'$$,
  '23514', 'IMPROCEDENTE sin decisión');

-- Lo que hace la aplicación sí entra: la RECTIFICACION se declara improcedente con su fundamento y su fecha.
UPDATE aud.solicitud_arco
   SET estado = 'IMPROCEDENTE', decision = 'IMPROCEDENTE', fundamento = 'La dirección registrada coincide con la del documento',
       decidida_en = '2026-10-20 10:00-05', decidida_por = gen_random_uuid(), respondida_en = '2026-10-20', version = version + 1
 WHERE id = '65000000-0000-0000-0000-0000000000e2';

-- ---------------------------------------------------------------------
-- Aportes: una fila por aportante, datos solo en APORTADO, y un ERROR se resuelve con un UPDATE.
-- ---------------------------------------------------------------------
INSERT INTO aud.aporte_arco (solicitud_id, aportante, tenant_id, estado, datos, aportado_en, intentos) VALUES
  ('65000000-0000-0000-0000-0000000000e1', 'PER', '65000000-0000-0000-0000-00000000000a', 'APORTADO', '{"persona":{"nombres":"Juana"}}', now(), 1),
  ('65000000-0000-0000-0000-0000000000e1', 'AUD', '65000000-0000-0000-0000-00000000000a', 'ERROR', NULL, NULL, 1);

SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.aporte_arco SET datos = NULL WHERE aportante = 'PER'$$, '23514', 'APORTADO sin datos');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.aporte_arco SET datos = '{}' WHERE aportante = 'AUD'$$, '23514', 'ERROR con datos');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.aporte_arco SET estado = 'PARCIAL' WHERE aportante = 'AUD'$$, '23514', 'estado de aporte desconocido');
SELECT aud_atencion_test.debe_fallar($$
  UPDATE aud.aporte_arco SET intentos = -1 WHERE aportante = 'AUD'$$, '23514', 'intentos negativos');
SELECT aud_atencion_test.debe_fallar($$
  INSERT INTO aud.aporte_arco (solicitud_id, aportante, tenant_id, estado)
  VALUES ('65000000-0000-0000-0000-0000000000e1', 'rest', '65000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '23514', 'código de aportante en minúsculas');
SELECT aud_atencion_test.debe_fallar($$
  INSERT INTO aud.aporte_arco (solicitud_id, aportante, tenant_id, estado)
  VALUES ('65000000-0000-0000-0000-0000000000e1', 'PER', '65000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '23505', 'segundo aporte del mismo aportante');
SELECT aud_atencion_test.debe_fallar($$
  INSERT INTO aud.aporte_arco (solicitud_id, aportante, tenant_id, estado)
  VALUES (gen_random_uuid(), 'PER', '65000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '23503', 'aporte de una solicitud que no existe');
SELECT aud_atencion_test.debe_fallar($$DELETE FROM aud.aporte_arco$$, '42501', 'DELETE de aporte');
SELECT aud_atencion_test.debe_fallar($$TRUNCATE aud.aporte_arco$$, '42501', 'TRUNCATE de aporte');

UPDATE aud.aporte_arco SET estado = 'SIN_DATOS', aportado_en = now(), intentos = intentos + 1
 WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e1' AND aportante = 'AUD';

-- ---------------------------------------------------------------------
-- Tenant B: no ve ni cambia aportes de A, no inserta con el tenant de A y no borra las marcas de alerta de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '65000000-0000-0000-0000-00000000000b', false);
DO $$
DECLARE filas int;
BEGIN
  IF EXISTS (SELECT 1 FROM aud.aporte_arco) THEN RAISE EXCEPTION 'B no debía ver aportes de A'; END IF;
  UPDATE aud.aporte_arco SET intentos = 9;
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía cambiar aportes de A'; END IF;
  DELETE FROM aud.alerta_arco WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía borrar las marcas de alerta de A'; END IF;
END $$;
SELECT aud_atencion_test.debe_fallar($$
  INSERT INTO aud.aporte_arco (solicitud_id, aportante, tenant_id, estado)
  VALUES ('65000000-0000-0000-0000-0000000000e1', 'REST', '65000000-0000-0000-0000-00000000000a', 'PENDIENTE')$$,
  '42501', 'B inserta un aporte con el tenant de A');

-- ---------------------------------------------------------------------
-- Prórroga del ACCESO el 26/10/2026: 20 días hábiles más desde el vencimiento, fechas de alerta del tramo nuevo y
-- las marcas borradas. aud.arco_por_alertar vuelve a devolver la solicitud cuando llega cada umbral nuevo.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.arco_por_alertar('2026-10-26', 500) WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e1') THEN
    RAISE EXCEPTION 'antes de la prórroga el 50 %% ya estaba alertado y el 80 %% no había llegado';
  END IF;
END $$;

SELECT set_config('app.tenant_id', '65000000-0000-0000-0000-00000000000a', false);
UPDATE aud.solicitud_arco
   SET prorrogada = true, prorroga_justificacion = 'El producto tardó en aportar los datos del titular', prorrogada_en = '2026-10-26 10:00-05',
       vence_original_en = vence_en, vence_en = '2026-12-01', alerta_50_en = '2026-11-19', alerta_80_en = '2026-11-26', version = version + 1
 WHERE id = '65000000-0000-0000-0000-0000000000e1';
DO $$
DECLARE filas int;
BEGIN
  DELETE FROM aud.alerta_arco WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 1 THEN RAISE EXCEPTION 'la prórroga debía borrar la marca del 50 %% de la solicitud'; END IF;
END $$;

SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.arco_por_alertar('2026-10-26', 500) WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e1') THEN
    RAISE EXCEPTION 'recién prorrogada no debía alertar: los umbrales del tramo nuevo no llegaron';
  END IF;
  IF (SELECT array_agg(umbral ORDER BY umbral) FROM aud.arco_por_alertar('2026-11-19', 500)
       WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e1') <> ARRAY[50] THEN
    RAISE EXCEPTION 'el 50 %% debía volver a salir sobre el tramo de prórroga';
  END IF;
  IF (SELECT array_agg(umbral ORDER BY umbral) FROM aud.arco_por_alertar('2026-11-26', 500)
       WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e1') <> ARRAY[50, 80] THEN
    RAISE EXCEPTION 'el 80 %% debía volver a salir sobre el tramo de prórroga';
  END IF;
  IF EXISTS (SELECT 1 FROM aud.arco_por_alertar('2026-11-26', 500) WHERE solicitud_id = '65000000-0000-0000-0000-0000000000e2') THEN
    RAISE EXCEPTION 'una solicitud IMPROCEDENTE no debía alertar';
  END IF;
END $$;

-- Respondida con su compilado deja de alertar.
SELECT set_config('app.tenant_id', '65000000-0000-0000-0000-00000000000a', false);
UPDATE aud.solicitud_arco
   SET estado = 'RESPONDIDA', decision = 'PROCEDE', fundamento = 'Se verificó la identidad del titular', decidida_en = now(),
       respondida_en = '2026-11-20', compilado_archivo_id = gen_random_uuid(), version = version + 1
 WHERE id = '65000000-0000-0000-0000-0000000000e1';
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.arco_por_alertar('2026-11-26', 500)
              WHERE solicitud_id IN ('65000000-0000-0000-0000-0000000000e1', '65000000-0000-0000-0000-0000000000e2')) THEN
    RAISE EXCEPTION 'una solicitud RESPONDIDA no debía alertar';
  END IF;
END $$;

-- Solo el rol de la aplicación lee los aportes.
SET ROLE aud_atencion_test_sin_permiso;
SELECT aud_atencion_test.debe_fallar($$SELECT 1 FROM aud.aporte_arco$$, '42501', 'lectura de aportes sin privilegio');

RESET ROLE;

-- Categoría de ARC: sensible y solo JSON.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM arc.categoria WHERE codigo = 'COMPILADO_ARCO' AND sensible
                  AND mimes_permitidos = ARRAY['application/json']) THEN
    RAISE EXCEPTION 'debía existir la categoría COMPILADO_ARCO sensible y solo JSON';
  END IF;
END $$;

-- Plantillas base: sin tenant, versión 1, activas, no personalizables y con un ejemplo por variable; ninguna variable
-- lleva el documento, el nombre, el correo ni la descripción del titular (TR-RNF-026).
DO $$ BEGIN
  IF (SELECT count(*) FROM ntf.plantilla
       WHERE tenant_id IS NULL AND codigo IN ('ARCO_RESPUESTA', 'ARCO_IMPROCEDENTE', 'ARCO_PRORROGA') AND version = 1 AND activa
         AND NOT personalizable AND idioma = 'es' AND canal = 'CORREO') <> 3 THEN
    RAISE EXCEPTION 'debían existir las plantillas base ARCO_RESPUESTA, ARCO_IMPROCEDENTE y ARCO_PRORROGA';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '65000000-0000-0000-0000-000000000001')
     <> '["derecho","detalle","fundamento","numero","resultado"]'::jsonb THEN
    RAISE EXCEPTION 'ARCO_RESPUESTA debía declarar derecho, detalle, fundamento, numero y resultado';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '65000000-0000-0000-0000-000000000002')
     <> '["derecho","fundamento","numero"]'::jsonb THEN
    RAISE EXCEPTION 'ARCO_IMPROCEDENTE debía declarar derecho, fundamento y numero';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '65000000-0000-0000-0000-000000000003')
     <> '["derecho","numero","vence_en","vence_original_en"]'::jsonb THEN
    RAISE EXCEPTION 'ARCO_PRORROGA debía declarar derecho, numero, vence_en y vence_original_en';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla, jsonb_array_elements(variables) variable
              WHERE codigo IN ('ARCO_RESPUESTA', 'ARCO_IMPROCEDENTE', 'ARCO_PRORROGA') AND tenant_id IS NULL
                AND (NOT variable ? 'ejemplo' OR variable->>'nombre' IN ('descripcion', 'nombre', 'correo', 'documento'))) THEN
    RAISE EXCEPTION 'cada variable debía declarar su ejemplo y ninguna debía llevar datos del titular';
  END IF;
END $$;

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      IF has_table_privilege(rol, 'aud.aporte_arco', 'SELECT') THEN
        RAISE EXCEPTION '% no debía acceder a los aportes ARCO', rol;
      END IF;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
