-- Prueba de 02o_aud_incidentes (spec 63). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra como superusuario y evalúa con aud_incidentes_test_app, sin BYPASSRLS y con los mismos
-- privilegios que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_incidentes_test_app') THEN
    CREATE ROLE aud_incidentes_test_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aud_incidentes_test_sin_permiso') THEN
    CREATE ROLE aud_incidentes_test_sin_permiso NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA aud TO aud_incidentes_test_app, aud_incidentes_test_sin_permiso;
GRANT SELECT, INSERT, UPDATE ON aud.incidente, aud.contador_incidente TO aud_incidentes_test_app;
GRANT SELECT, INSERT ON aud.incidente_tenant, aud.alerta_incidente TO aud_incidentes_test_app;
GRANT EXECUTE ON FUNCTION aud.incidentes_por_alertar(timestamptz, integer) TO aud_incidentes_test_app;

CREATE SCHEMA aud_incidentes_test;
CREATE FUNCTION aud_incidentes_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA aud_incidentes_test TO aud_incidentes_test_app, aud_incidentes_test_sin_permiso;

-- Operador (A), otro tenant (B) y dos clientes afectados.
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('63000000-0000-0000-0000-00000000000a', 'aud-incidentes-a', 'Incidentes operador A', 'ACTIVO', 1),
  ('63000000-0000-0000-0000-00000000000b', 'aud-incidentes-b', 'Incidentes otro B', 'ACTIVO', 1),
  ('63000000-0000-0000-0000-0000000000c1', 'aud-incidentes-c1', 'Incidentes cliente 1', 'ACTIVO', 1),
  ('63000000-0000-0000-0000-0000000000c2', 'aud-incidentes-c2', 'Incidentes cliente 2', 'ACTIVO', 1);

SET ROLE aud_incidentes_test_app;
SELECT set_config('app.tenant_id', '63000000-0000-0000-0000-00000000000a', false);

-- ---------------------------------------------------------------------
-- Tenant A: uno ABIERTO conocido hace 41 h con la alerta de 24 ya emitida, uno ABIERTO de hace 2 h y un BORRADOR.
-- ---------------------------------------------------------------------
INSERT INTO aud.incidente (id, tenant_id, codigo, origen, fecha_conocimiento, descripcion, categorias_datos, estado, registrado_por) VALUES
  ('63000000-0000-0000-0000-0000000000e1', '63000000-0000-0000-0000-00000000000a', 'INC-2026-0001', 'MANUAL',
   now() - interval '41 hours', 'Acceso indebido a la base de clientes', ARRAY['IDENTIFICACION', 'CONTACTO'], 'ABIERTO', gen_random_uuid()),
  ('63000000-0000-0000-0000-0000000000e2', '63000000-0000-0000-0000-00000000000a', 'INC-2026-0002', 'MANUAL',
   now() - interval '2 hours', 'Correo enviado al destinatario equivocado', '{}', 'ABIERTO', gen_random_uuid());
INSERT INTO aud.incidente (id, tenant_id, codigo, origen, evento_origen_id, descripcion, estado) VALUES
  ('63000000-0000-0000-0000-0000000000e3', '63000000-0000-0000-0000-00000000000a', 'INC-2026-0003', 'INTEGRIDAD',
   '63000000-0000-0000-0000-0000000000f1', 'Rotura de la cadena de auditoría', 'BORRADOR');
INSERT INTO aud.incidente_tenant (incidente_id, tenant_afectado_id, tenant_id) VALUES
  ('63000000-0000-0000-0000-0000000000e1', '63000000-0000-0000-0000-0000000000c1', '63000000-0000-0000-0000-00000000000a'),
  ('63000000-0000-0000-0000-0000000000e1', '63000000-0000-0000-0000-0000000000c2', '63000000-0000-0000-0000-00000000000a');
INSERT INTO aud.alerta_incidente (incidente_id, umbral_horas, emitida_en, tenant_id) VALUES
  ('63000000-0000-0000-0000-0000000000e1', 24, now() - interval '17 hours', '63000000-0000-0000-0000-00000000000a');
INSERT INTO aud.contador_incidente (tenant_id, anio, ultimo) VALUES ('63000000-0000-0000-0000-00000000000a', 2026, 3);

-- vence_en es fecha_conocimiento + 48 h corridas, y nulo sin fecha de conocimiento.
DO $$ BEGIN
  IF (SELECT vence_en - fecha_conocimiento FROM aud.incidente WHERE id = '63000000-0000-0000-0000-0000000000e1') <> interval '48 hours' THEN
    RAISE EXCEPTION 'vence_en debía ser fecha_conocimiento + 48 h';
  END IF;
  IF (SELECT vence_en FROM aud.incidente WHERE id = '63000000-0000-0000-0000-0000000000e3') IS NOT NULL THEN
    RAISE EXCEPTION 'un BORRADOR no debía tener vence_en';
  END IF;
END $$;
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET vence_en = now() WHERE id = '63000000-0000-0000-0000-0000000000e1'$$,
  '428C9', 'vence_en es generada');

-- CHECK del incidente.
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET estado = 'ABIERTO' WHERE id = '63000000-0000-0000-0000-0000000000e3'$$,
  '23514', 'ABIERTO sin fecha de conocimiento');
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET estado = 'NOTIFICADO_FUERA_DE_PLAZO', notificado_anpd_en = now() WHERE id = '63000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'NOTIFICADO_FUERA_DE_PLAZO sin justificación');
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET estado = 'NOTIFICADO' WHERE id = '63000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'NOTIFICADO sin fecha de notificación');
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET estado = 'DESCARTADO' WHERE id = '63000000-0000-0000-0000-0000000000e3'$$,
  '23514', 'DESCARTADO sin motivo');
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET estado = 'VENCIDO' WHERE id = '63000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'estado desconocido');
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET titulares_estimados = -1 WHERE id = '63000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'titulares negativos');
SELECT aud_incidentes_test.debe_fallar($$
  UPDATE aud.incidente SET codigo = 'INC-26-1' WHERE id = '63000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'código con otro formato');
SELECT aud_incidentes_test.debe_fallar($$
  INSERT INTO aud.incidente (id, tenant_id, codigo, origen, descripcion, estado)
  VALUES (gen_random_uuid(), '63000000-0000-0000-0000-00000000000a', 'INC-2026-0004', 'INTEGRIDAD', 'Sin evento', 'BORRADOR')$$,
  '23514', 'origen INTEGRIDAD sin evento');
SELECT aud_incidentes_test.debe_fallar($$
  INSERT INTO aud.incidente (id, tenant_id, codigo, origen, evento_origen_id, descripcion, estado)
  VALUES (gen_random_uuid(), '63000000-0000-0000-0000-00000000000a', 'INC-2026-0004', 'INTEGRIDAD',
          '63000000-0000-0000-0000-0000000000f1', 'Misma rotura', 'BORRADOR')$$,
  '23505', 'dos borradores de la misma rotura');
SELECT aud_incidentes_test.debe_fallar($$
  INSERT INTO aud.incidente (id, tenant_id, codigo, origen, descripcion, estado, fecha_conocimiento)
  VALUES (gen_random_uuid(), '63000000-0000-0000-0000-00000000000a', 'INC-2026-0001', 'MANUAL', 'Repetido', 'ABIERTO', now())$$,
  '23505', 'código repetido en el tenant');

-- Umbrales y tenants afectados: solo 24, 40 y 48; una alerta por umbral; el afectado existe en org.
SELECT aud_incidentes_test.debe_fallar($$
  INSERT INTO aud.alerta_incidente (incidente_id, umbral_horas, emitida_en, tenant_id)
  VALUES ('63000000-0000-0000-0000-0000000000e1', 12, now(), '63000000-0000-0000-0000-00000000000a')$$,
  '23514', 'umbral que no existe');
SELECT aud_incidentes_test.debe_fallar($$
  INSERT INTO aud.alerta_incidente (incidente_id, umbral_horas, emitida_en, tenant_id)
  VALUES ('63000000-0000-0000-0000-0000000000e1', 24, now(), '63000000-0000-0000-0000-00000000000a')$$,
  '23505', 'segunda alerta del mismo umbral');
SELECT aud_incidentes_test.debe_fallar($$
  INSERT INTO aud.incidente_tenant (incidente_id, tenant_afectado_id, tenant_id)
  VALUES ('63000000-0000-0000-0000-0000000000e2', gen_random_uuid(), '63000000-0000-0000-0000-00000000000a')$$,
  '23503', 'tenant afectado inexistente');

-- Sin DELETE ni TRUNCATE; las alertas y los afectados no se editan.
SELECT aud_incidentes_test.debe_fallar($$DELETE FROM aud.incidente$$, '42501', 'DELETE de incidente');
SELECT aud_incidentes_test.debe_fallar($$TRUNCATE aud.incidente CASCADE$$, '42501', 'TRUNCATE de incidente');
SELECT aud_incidentes_test.debe_fallar($$DELETE FROM aud.alerta_incidente$$, '42501', 'DELETE de alerta');
SELECT aud_incidentes_test.debe_fallar($$UPDATE aud.alerta_incidente SET emitida_en = now()$$, '42501', 'UPDATE de alerta');
SELECT aud_incidentes_test.debe_fallar($$UPDATE aud.incidente_tenant SET tenant_id = tenant_id$$, '42501', 'UPDATE de afectados');

-- ---------------------------------------------------------------------
-- Tenant B: no ve ni cambia nada de A, ni inserta con el tenant de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '63000000-0000-0000-0000-00000000000b', false);
DO $$
DECLARE filas int;
BEGIN
  IF EXISTS (SELECT 1 FROM aud.incidente) OR EXISTS (SELECT 1 FROM aud.incidente_tenant)
     OR EXISTS (SELECT 1 FROM aud.alerta_incidente) OR EXISTS (SELECT 1 FROM aud.contador_incidente) THEN
    RAISE EXCEPTION 'B no debía ver incidentes, afectados, alertas ni contadores de A';
  END IF;
  UPDATE aud.incidente SET descripcion = 'cambiada' WHERE id = '63000000-0000-0000-0000-0000000000e1';
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía cambiar el incidente de A'; END IF;
  UPDATE aud.contador_incidente SET ultimo = 0;
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía cambiar el contador de A'; END IF;
END $$;
SELECT aud_incidentes_test.debe_fallar($$
  INSERT INTO aud.incidente (id, tenant_id, codigo, origen, descripcion, estado, fecha_conocimiento)
  VALUES (gen_random_uuid(), '63000000-0000-0000-0000-00000000000a', 'INC-2026-0009', 'MANUAL', 'Ajeno', 'ABIERTO', now())$$,
  '42501', 'B inserta un incidente con el tenant de A');
-- B tiene su propio INC-2026-0001: el código es único por tenant.
INSERT INTO aud.incidente (id, tenant_id, codigo, origen, descripcion, estado, fecha_conocimiento)
VALUES ('63000000-0000-0000-0000-0000000000e9', '63000000-0000-0000-0000-00000000000b', 'INC-2026-0001', 'MANUAL',
        'Incidente de B', 'ABIERTO', now() - interval '25 hours');

-- ---------------------------------------------------------------------
-- La función corre como org_lector: de todos los tenants, solo ABIERTO y solo los umbrales sin alerta.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.incidente) THEN RAISE EXCEPTION 'sin tenant no debía ver incidentes'; END IF;

  IF (SELECT array_agg(row(alerta.incidente_id, alerta.umbral_horas)::text ORDER BY alerta.incidente_id, alerta.umbral_horas)
        FROM aud.incidentes_por_alertar(now(), 500) AS alerta)
     <> ARRAY['(63000000-0000-0000-0000-0000000000e1,40)', '(63000000-0000-0000-0000-0000000000e9,24)'] THEN
    RAISE EXCEPTION 'incidentes_por_alertar debía dar el 40 de A (el 24 ya salió) y el 24 de B, sin el de 2 h ni el BORRADOR';
  END IF;
  IF (SELECT tenant_id FROM aud.incidentes_por_alertar(now(), 500) WHERE incidente_id = '63000000-0000-0000-0000-0000000000e9')
     <> '63000000-0000-0000-0000-00000000000b' THEN
    RAISE EXCEPTION 'incidentes_por_alertar debía devolver el tenant de cada incidente';
  END IF;
  IF (SELECT count(*) FROM aud.incidentes_por_alertar(now(), 1)) <> 1 THEN
    RAISE EXCEPTION 'incidentes_por_alertar debía respetar el límite';
  END IF;
  IF (SELECT array_agg(alerta.umbral_horas ORDER BY alerta.umbral_horas) FROM aud.incidentes_por_alertar(now() + interval '8 hours', 500) AS alerta
       WHERE alerta.incidente_id = '63000000-0000-0000-0000-0000000000e1') <> ARRAY[40, 48] THEN
    RAISE EXCEPTION 'pasadas las 48 h, A debía tener pendientes el 40 y el 48';
  END IF;
END $$;

-- Con la alerta de 40 emitida, A ya no sale; un incidente NOTIFICADO tampoco.
SELECT set_config('app.tenant_id', '63000000-0000-0000-0000-00000000000a', false);
INSERT INTO aud.alerta_incidente (incidente_id, umbral_horas, emitida_en, tenant_id)
VALUES ('63000000-0000-0000-0000-0000000000e1', 40, now(), '63000000-0000-0000-0000-00000000000a');
SELECT set_config('app.tenant_id', '63000000-0000-0000-0000-00000000000b', false);
UPDATE aud.incidente SET estado = 'NOTIFICADO', notificado_anpd_en = now(), version = version + 1
 WHERE id = '63000000-0000-0000-0000-0000000000e9';
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM aud.incidentes_por_alertar(now(), 500)) THEN
    RAISE EXCEPTION 'con las alertas emitidas o el incidente notificado no debía quedar nada por alertar';
  END IF;
END $$;

-- Solo el rol de la aplicación ejecuta la función y lee las tablas.
SET ROLE aud_incidentes_test_sin_permiso;
SELECT aud_incidentes_test.debe_fallar($$SELECT * FROM aud.incidentes_por_alertar(now(), 10)$$, '42501', 'incidentes_por_alertar sin EXECUTE');
SELECT aud_incidentes_test.debe_fallar($$SELECT 1 FROM aud.incidente$$, '42501', 'lectura de incidente sin privilegio');

RESET ROLE;

-- Plantillas base: sin tenant, versión 1, activas, no personalizables y con un ejemplo por variable; ninguna variable
-- lleva la descripción, las medidas ni datos personales (TR-RNF-026).
DO $$ BEGIN
  IF (SELECT count(*) FROM ntf.plantilla
       WHERE tenant_id IS NULL AND codigo IN ('INCIDENTE_REGISTRADO', 'INCIDENTE_POR_VENCER') AND version = 1 AND activa
         AND NOT personalizable AND idioma = 'es' AND canal = 'CORREO') <> 2 THEN
    RAISE EXCEPTION 'debían existir las plantillas base INCIDENTE_REGISTRADO e INCIDENTE_POR_VENCER';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '63000000-0000-0000-0000-000000000001')
     <> '["codigo","tenants_afectados","vence_en"]'::jsonb THEN
    RAISE EXCEPTION 'INCIDENTE_REGISTRADO debía declarar codigo, tenants_afectados y vence_en';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable WHERE id = '63000000-0000-0000-0000-000000000002')
     <> '["aviso","codigo","vence_en"]'::jsonb THEN
    RAISE EXCEPTION 'INCIDENTE_POR_VENCER debía declarar aviso, codigo y vence_en';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla, jsonb_array_elements(variables) variable
              WHERE codigo IN ('INCIDENTE_REGISTRADO', 'INCIDENTE_POR_VENCER') AND tenant_id IS NULL
                AND (NOT variable ? 'ejemplo' OR variable->>'nombre' IN ('descripcion', 'medidas'))) THEN
    RAISE EXCEPTION 'cada variable debía declarar su ejemplo y ninguna debía ser la descripción o las medidas';
  END IF;
END $$;

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      IF has_table_privilege(rol, 'aud.incidente', 'SELECT') OR has_table_privilege(rol, 'aud.alerta_incidente', 'SELECT')
         OR has_table_privilege(rol, 'aud.incidente_tenant', 'SELECT') OR has_table_privilege(rol, 'aud.contador_incidente', 'SELECT')
         OR has_function_privilege(rol, 'aud.incidentes_por_alertar(timestamptz, integer)', 'EXECUTE') THEN
        RAISE EXCEPTION '% no debía acceder a los incidentes', rol;
      END IF;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
