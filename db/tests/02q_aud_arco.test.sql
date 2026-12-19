-- Prueba de 02q_aud_arco (spec 64). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con
-- db/ aplicado. Siembra como superusuario y evalúa con aud_arco_test_app, sin BYPASSRLS y con los mismos privilegios
-- que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_arco_test_app') THEN
    CREATE ROLE aud_arco_test_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_arco_test_sin_permiso') THEN
    CREATE ROLE aud_arco_test_sin_permiso NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA aud TO aud_arco_test_app, aud_arco_test_sin_permiso;
GRANT SELECT, INSERT, UPDATE ON aud.solicitud_arco, aud.contador_arco TO aud_arco_test_app;
GRANT SELECT, INSERT ON aud.alerta_arco TO aud_arco_test_app;
GRANT EXECUTE ON FUNCTION aud.arco_por_alertar(date, integer) TO aud_arco_test_app;

CREATE SCHEMA aud_arco_test;
CREATE FUNCTION aud_arco_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA aud_arco_test TO aud_arco_test_app, aud_arco_test_sin_permiso;

SET ROLE aud_arco_test_app;
SELECT set_config('app.tenant_id', '64000000-0000-0000-0000-00000000000a', false);

-- ---------------------------------------------------------------------
-- Tenant A: un ACCESO con el 50 % vencido y el 80 % por venir, una RECTIFICACION con los dos vencidos y el 50 % ya
-- emitido, y una CANCELACION CERRADA con los dos vencidos.
-- ---------------------------------------------------------------------
INSERT INTO aud.solicitud_arco (id, tenant_id, numero, derecho, descripcion, canal, titular_tipo_documento, titular_numero_documento,
                                titular_nombre, titular_correo, documento_archivo_id, estado, recibida_en, plazo_dias_habiles,
                                vence_en, alerta_50_en, alerta_80_en, registrada_por) VALUES
  ('64000000-0000-0000-0000-0000000000e1', '64000000-0000-0000-0000-00000000000a', 'ARCO-2026-00001', 'ACCESO',
   'Quiero saber qué datos míos guardan', 'CORREO', 'DNI', '45678912', 'Juana Quispe', 'juana@correo.pe', gen_random_uuid(),
   'REGISTRADA', '2026-10-12', 20, '2026-11-07', '2026-10-24', '2026-11-02', gen_random_uuid()),
  ('64000000-0000-0000-0000-0000000000e2', '64000000-0000-0000-0000-00000000000a', 'ARCO-2026-00002', 'RECTIFICACION',
   'Corrijan mi dirección de entrega', 'PRESENCIAL', 'CE', '001234567', 'Pedro Mamani', NULL, gen_random_uuid(),
   'EN_ATENCION', '2026-10-01', 10, '2026-10-13', '2026-10-07', '2026-10-09', gen_random_uuid()),
  ('64000000-0000-0000-0000-0000000000e3', '64000000-0000-0000-0000-00000000000a', 'ARCO-2026-00003', 'CANCELACION',
   'Borren mis datos de su base', 'PRESENCIAL', 'DNI', '12345678', 'Rosa Huamán', NULL, gen_random_uuid(),
   'CERRADA', '2026-09-01', 10, '2026-09-15', '2026-09-08', '2026-09-11', gen_random_uuid());
INSERT INTO aud.alerta_arco (solicitud_id, umbral, emitida_en, tenant_id) VALUES
  ('64000000-0000-0000-0000-0000000000e2', 50, '2026-10-07 12:00-05', '64000000-0000-0000-0000-00000000000a');
INSERT INTO aud.contador_arco (tenant_id, anio, ultimo) VALUES ('64000000-0000-0000-0000-00000000000a', 2026, 3);

-- CHECK de la solicitud.
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET titular_correo = NULL WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'canal CORREO sin correo del titular');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET vence_en = recibida_en WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'vence_en no posterior a recibida_en');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET estado = 'VENCIDA' WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'estado desconocido');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET derecho = 'PORTABILIDAD' WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'derecho desconocido');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET canal = 'PORTAL' WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'canal fuera de R2');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET descripcion = '  corta   ' WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'descripción de menos de 10 caracteres');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET titular_tipo_documento = 'LE' WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'tipo de documento desconocido');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET numero = 'ARCO-26-1' WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'número con otro formato');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET numero = 'ARCO-2026-00002' WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23505', 'número repetido en el tenant');
SELECT aud_arco_test.debe_fallar($$
  UPDATE aud.solicitud_arco SET plazo_dias_habiles = 0 WHERE id = '64000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'plazo de cero días');

-- Umbrales: solo 50 y 80, una alerta por umbral, de una solicitud que existe.
SELECT aud_arco_test.debe_fallar($$
  INSERT INTO aud.alerta_arco (solicitud_id, umbral, emitida_en, tenant_id)
  VALUES ('64000000-0000-0000-0000-0000000000e1', 90, now(), '64000000-0000-0000-0000-00000000000a')$$,
  '23514', 'umbral que no existe');
SELECT aud_arco_test.debe_fallar($$
  INSERT INTO aud.alerta_arco (solicitud_id, umbral, emitida_en, tenant_id)
  VALUES ('64000000-0000-0000-0000-0000000000e2', 50, now(), '64000000-0000-0000-0000-00000000000a')$$,
  '23505', 'segunda alerta del mismo umbral');
SELECT aud_arco_test.debe_fallar($$
  INSERT INTO aud.alerta_arco (solicitud_id, umbral, emitida_en, tenant_id)
  VALUES (gen_random_uuid(), 50, now(), '64000000-0000-0000-0000-00000000000a')$$,
  '23503', 'alerta de una solicitud que no existe');

-- Sin DELETE ni TRUNCATE; las alertas no se editan.
SELECT aud_arco_test.debe_fallar($$DELETE FROM aud.solicitud_arco$$, '42501', 'DELETE de solicitud');
SELECT aud_arco_test.debe_fallar($$TRUNCATE aud.solicitud_arco CASCADE$$, '42501', 'TRUNCATE de solicitud');
SELECT aud_arco_test.debe_fallar($$DELETE FROM aud.alerta_arco$$, '42501', 'DELETE de alerta');
SELECT aud_arco_test.debe_fallar($$UPDATE aud.alerta_arco SET emitida_en = now()$$, '42501', 'UPDATE de alerta');
SELECT aud_arco_test.debe_fallar($$DELETE FROM aud.contador_arco$$, '42501', 'DELETE de contador');

-- ---------------------------------------------------------------------
-- Tenant B: no ve ni cambia nada de A, ni inserta con el tenant de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '64000000-0000-0000-0000-00000000000b', false);
DO $$
DECLARE filas int;
BEGIN
  IF EXISTS (SELECT 1 FROM aud.solicitud_arco) OR EXISTS (SELECT 1 FROM aud.alerta_arco) OR EXISTS (SELECT 1 FROM aud.contador_arco) THEN
    RAISE EXCEPTION 'B no debía ver solicitudes, alertas ni contadores de A';
  END IF;
  UPDATE aud.solicitud_arco SET estado = 'CERRADA' WHERE id = '64000000-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía cambiar la solicitud de A'; END IF;
  UPDATE aud.contador_arco SET ultimo = 0;
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía cambiar el contador de A'; END IF;
END $$;
SELECT aud_arco_test.debe_fallar($$
  INSERT INTO aud.solicitud_arco (id, tenant_id, numero, derecho, descripcion, canal, titular_tipo_documento, titular_numero_documento,
                                  titular_nombre, documento_archivo_id, estado, recibida_en, plazo_dias_habiles, vence_en, alerta_50_en, alerta_80_en)
  VALUES (gen_random_uuid(), '64000000-0000-0000-0000-00000000000a', 'ARCO-2026-00009', 'ACCESO', 'Solicitud ajena de B', 'PRESENCIAL',
          'DNI', '87654321', 'Ajeno', gen_random_uuid(), 'REGISTRADA', '2026-10-12', 20, '2026-11-07', '2026-10-24', '2026-11-02')$$,
  '42501', 'B inserta una solicitud con el tenant de A');
-- B tiene su propio ARCO-2026-00001: el número es único por tenant. Su 80 % ya llegó.
INSERT INTO aud.solicitud_arco (id, tenant_id, numero, derecho, descripcion, canal, titular_tipo_documento, titular_numero_documento,
                                titular_nombre, documento_archivo_id, estado, recibida_en, plazo_dias_habiles, vence_en, alerta_50_en, alerta_80_en)
VALUES ('64000000-0000-0000-0000-0000000000e9', '64000000-0000-0000-0000-00000000000b', 'ARCO-2026-00001', 'OPOSICION',
        'Me opongo al envío de publicidad', 'PRESENCIAL', 'DNI', '45678912', 'Juana Quispe', gen_random_uuid(), 'REGISTRADA',
        '2026-10-01', 10, '2026-10-15', '2026-10-08', '2026-10-13');

-- ---------------------------------------------------------------------
-- La función corre como org_lector: de todos los tenants, solo estados abiertos y solo los umbrales sin alerta cuya
-- fecha llegó. «Hoy» es el 26/10/2026.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.solicitud_arco) THEN RAISE EXCEPTION 'sin tenant no debía ver solicitudes'; END IF;

  IF (SELECT array_agg(row(alerta.solicitud_id, alerta.umbral)::text ORDER BY alerta.solicitud_id, alerta.umbral)
        FROM aud.arco_por_alertar('2026-10-26', 500) AS alerta)
     <> ARRAY['(64000000-0000-0000-0000-0000000000e1,50)', '(64000000-0000-0000-0000-0000000000e2,80)',
              '(64000000-0000-0000-0000-0000000000e9,50)', '(64000000-0000-0000-0000-0000000000e9,80)'] THEN
    RAISE EXCEPTION 'arco_por_alertar debía dar el 50 de e1 (el 80 no llegó), el 80 de e2 (el 50 ya salió) y los dos de B, sin la CERRADA';
  END IF;
  IF (SELECT DISTINCT tenant_id FROM aud.arco_por_alertar('2026-10-26', 500) WHERE solicitud_id = '64000000-0000-0000-0000-0000000000e9')
     <> '64000000-0000-0000-0000-00000000000b' THEN
    RAISE EXCEPTION 'arco_por_alertar debía devolver el tenant de cada solicitud';
  END IF;
  IF (SELECT count(*) FROM aud.arco_por_alertar('2026-10-26', 1)) <> 1 THEN
    RAISE EXCEPTION 'arco_por_alertar debía respetar el límite';
  END IF;
  IF EXISTS (SELECT 1 FROM aud.arco_por_alertar('2026-10-06', 500)) THEN
    RAISE EXCEPTION 'antes de toda fecha de alerta no debía quedar nada por alertar';
  END IF;
END $$;

-- Con las alertas emitidas y B respondida, ya no sale nada.
SELECT set_config('app.tenant_id', '64000000-0000-0000-0000-00000000000a', false);
INSERT INTO aud.alerta_arco (solicitud_id, umbral, emitida_en, tenant_id) VALUES
  ('64000000-0000-0000-0000-0000000000e1', 50, now(), '64000000-0000-0000-0000-00000000000a'),
  ('64000000-0000-0000-0000-0000000000e2', 80, now(), '64000000-0000-0000-0000-00000000000a');
SELECT set_config('app.tenant_id', '64000000-0000-0000-0000-00000000000b', false);
-- Desde 02s_aud_arco_atencion (spec 65) una RESPONDIDA lleva su decisión y su fecha de respuesta.
UPDATE aud.solicitud_arco
   SET estado = 'RESPONDIDA', decision = 'PROCEDE', fundamento = 'Se dejó de enviar publicidad al titular', respondida_en = '2026-10-26',
       version = version + 1
 WHERE id = '64000000-0000-0000-0000-0000000000e9';
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.arco_por_alertar('2026-10-26', 500)) THEN
    RAISE EXCEPTION 'con las alertas emitidas o la solicitud respondida no debía quedar nada por alertar';
  END IF;
END $$;

-- Solo el rol de la aplicación ejecuta la función y lee las tablas.
SET ROLE aud_arco_test_sin_permiso;
SELECT aud_arco_test.debe_fallar($$SELECT * FROM aud.arco_por_alertar('2026-10-26', 10)$$, '42501', 'arco_por_alertar sin EXECUTE');
SELECT aud_arco_test.debe_fallar($$SELECT 1 FROM aud.solicitud_arco$$, '42501', 'lectura de solicitud sin privilegio');

RESET ROLE;

-- Categoría de ARC: sensible, PDF, JPG y PNG.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM arc.categoria WHERE codigo = 'DOCUMENTO_IDENTIDAD' AND sensible
                  AND mimes_permitidos @> ARRAY['application/pdf', 'image/jpeg', 'image/png']
                  AND cardinality(mimes_permitidos) = 3) THEN
    RAISE EXCEPTION 'debía existir la categoría DOCUMENTO_IDENTIDAD sensible con PDF, JPG y PNG';
  END IF;
END $$;

-- Plantillas base: sin tenant, versión 1, activas, no personalizables y con un ejemplo por variable; ninguna variable
-- lleva el documento, el nombre, el correo ni la descripción del titular (TR-RNF-026).
DO $$ BEGIN
  IF (SELECT count(*) FROM ntf.plantilla
       WHERE tenant_id IS NULL AND codigo IN ('ARCO_CONSTANCIA', 'ARCO_POR_VENCER') AND version = 1 AND activa
         AND NOT personalizable AND idioma = 'es' AND canal = 'CORREO') <> 2 THEN
    RAISE EXCEPTION 'debían existir las plantillas base ARCO_CONSTANCIA y ARCO_POR_VENCER';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '64000000-0000-0000-0000-000000000001')
     <> '["derecho","numero","recibida_en","vence_en"]'::jsonb THEN
    RAISE EXCEPTION 'ARCO_CONSTANCIA debía declarar derecho, numero, recibida_en y vence_en';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '64000000-0000-0000-0000-000000000002')
     <> '["dias","numero","vence_en"]'::jsonb THEN
    RAISE EXCEPTION 'ARCO_POR_VENCER debía declarar dias, numero y vence_en';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla, jsonb_array_elements(variables) variable
              WHERE codigo IN ('ARCO_CONSTANCIA', 'ARCO_POR_VENCER') AND tenant_id IS NULL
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
      IF has_table_privilege(rol, 'aud.solicitud_arco', 'SELECT') OR has_table_privilege(rol, 'aud.alerta_arco', 'SELECT')
         OR has_table_privilege(rol, 'aud.contador_arco', 'SELECT')
         OR has_function_privilege(rol, 'aud.arco_por_alertar(date, integer)', 'EXECUTE') THEN
        RAISE EXCEPTION '% no debía acceder a las solicitudes ARCO', rol;
      END IF;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
