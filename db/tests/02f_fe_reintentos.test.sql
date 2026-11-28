-- Prueba de 02f_fe_reintentos (spec 56). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con
-- db/ aplicado. Siembra como superusuario y evalúa con fe_reintentos_test_app, sin BYPASSRLS y con los mismos
-- privilegios que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_reintentos_test_app') THEN
    CREATE ROLE fe_reintentos_test_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_reintentos_test_sin_permiso') THEN
    CREATE ROLE fe_reintentos_test_sin_permiso NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA fe TO fe_reintentos_test_app, fe_reintentos_test_sin_permiso;
GRANT SELECT, INSERT, UPDATE ON fe.reintento_envio TO fe_reintentos_test_app;
GRANT EXECUTE ON FUNCTION fe.reintentos_debidos(timestamptz, integer) TO fe_reintentos_test_app;
GRANT EXECUTE ON FUNCTION fe.reintentos_por_alertar(timestamptz, integer) TO fe_reintentos_test_app;
GRANT EXECUTE ON FUNCTION fe.reintentos_conteo() TO fe_reintentos_test_app;

CREATE SCHEMA fe_reintentos_test;
CREATE FUNCTION fe_reintentos_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA fe_reintentos_test TO fe_reintentos_test_app, fe_reintentos_test_sin_permiso;

-- ---------------------------------------------------------------------
-- Dos tenants con empresa, sucursal, emisor y tres comprobantes pendientes en A y uno en B.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('56000000-0000-0000-0000-00000000000a', 'fe-reintentos-a', 'FE reintentos A', 'ACTIVO', 1),
  ('56000000-0000-0000-0000-00000000000b', 'fe-reintentos-b', 'FE reintentos B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('56000000-0000-0000-0000-0000000000a1', '56000000-0000-0000-0000-00000000000a', '20601234561', 'FE reintentos A SAC', 1),
  ('56000000-0000-0000-0000-0000000000b1', '56000000-0000-0000-0000-00000000000b', '20512345678', 'FE reintentos B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('56000000-0000-0000-0000-0000000005a1', '56000000-0000-0000-0000-00000000000a', '56000000-0000-0000-0000-0000000000a1', 'PRI', 'Principal A', '0000', true, 1),
  ('56000000-0000-0000-0000-0000000005b1', '56000000-0000-0000-0000-00000000000b', '56000000-0000-0000-0000-0000000000b1', 'PRI', 'Principal B', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('56000000-0000-0000-0000-0000000e0a01', '56000000-0000-0000-0000-00000000000a', '56000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '56000000-0000-0000-0000-0000000000f1', 'CONFIGURADO'),
  ('56000000-0000-0000-0000-0000000e0b01', '56000000-0000-0000-0000-00000000000b', '56000000-0000-0000-0000-0000000000b1',
   'SIMULADO', '56000000-0000-0000-0000-0000000000f1', 'CONFIGURADO');

SELECT set_config('app.tenant_id', '56000000-0000-0000-0000-00000000000a', false);
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
SELECT ('56000000-0000-0000-0000-0000000c0a0' || numero)::uuid, '56000000-0000-0000-0000-00000000000a',
       '56000000-0000-0000-0000-0000000000a1', '56000000-0000-0000-0000-0000000005a1', '56000000-0000-0000-0000-0000000e0a01',
       '03', 'B002', numero, '2026-11-25', 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00,
       0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat(numero::text, 64)
  FROM generate_series(1, 3) AS numero;

SELECT set_config('app.tenant_id', '56000000-0000-0000-0000-00000000000b', false);
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
VALUES ('56000000-0000-0000-0000-0000000c0b01', '56000000-0000-0000-0000-00000000000b', '56000000-0000-0000-0000-0000000000b1',
        '56000000-0000-0000-0000-0000000005b1', '56000000-0000-0000-0000-0000000e0b01', '03', 'B001', 1, '2026-11-25', 'PEN', 'CONTADO',
        'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('9', 64));

SET ROLE fe_reintentos_test_app;

-- ---------------------------------------------------------------------
-- Tenant A: uno debido hace 10 min, uno debido en el futuro pero a menos de 24 h del plazo, y uno ya RESUELTO.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '56000000-0000-0000-0000-00000000000a', false);

INSERT INTO fe.reintento_envio (comprobante_id, tenant_id, estado, intentos, ultimo_resultado, proximo_intento_en, vence_envio_en) VALUES
  ('56000000-0000-0000-0000-0000000c0a01', '56000000-0000-0000-0000-00000000000a', 'PENDIENTE', 3, 'ERROR_TECNICO',
   now() - interval '10 minutes', now() + interval '3 days'),
  ('56000000-0000-0000-0000-0000000c0a02', '56000000-0000-0000-0000-00000000000a', 'PENDIENTE', 1, 'CREDENCIAL_INVALIDA',
   now() + interval '30 minutes', now() + interval '12 hours'),
  ('56000000-0000-0000-0000-0000000c0a03', '56000000-0000-0000-0000-00000000000a', 'PENDIENTE', 3, 'ERROR_TECNICO',
   now() - interval '30 minutes', now() - interval '1 hour');
UPDATE fe.reintento_envio SET estado = 'RESUELTO', version = version + 1, modificado_en = now()
 WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a03';

-- CHECK del calendario.
SELECT fe_reintentos_test.debe_fallar($$
  UPDATE fe.reintento_envio SET ultimo_resultado = 'ACEPTADO' WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a01'$$,
  '23514', 'un resultado final no es motivo de reintento');
SELECT fe_reintentos_test.debe_fallar($$
  UPDATE fe.reintento_envio SET estado = 'VENCIDO' WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a01'$$,
  '23514', 'estado desconocido');
SELECT fe_reintentos_test.debe_fallar($$
  UPDATE fe.reintento_envio SET intentos = 0 WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a01'$$,
  '23514', 'cero intentos');
SELECT fe_reintentos_test.debe_fallar($$
  INSERT INTO fe.reintento_envio (comprobante_id, tenant_id, estado, intentos, ultimo_resultado, proximo_intento_en, vence_envio_en)
  VALUES ('56000000-0000-0000-0000-0000000c0a01', '56000000-0000-0000-0000-00000000000a', 'PENDIENTE', 1, 'NO_ENVIADO', now(), now())$$,
  '23505', 'dos filas para el mismo comprobante');

-- RESUELTO es terminal: no vuelve a PENDIENTE ni cambia otra columna.
SELECT fe_reintentos_test.debe_fallar($$
  UPDATE fe.reintento_envio SET estado = 'PENDIENTE' WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a03'$$,
  '23001', 'RESUELTO vuelve a PENDIENTE');
SELECT fe_reintentos_test.debe_fallar($$
  UPDATE fe.reintento_envio SET intentos = 9 WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a03'$$,
  '23001', 'RESUELTO cambia sus intentos');

-- Sin DELETE ni TRUNCATE.
SELECT fe_reintentos_test.debe_fallar($$DELETE FROM fe.reintento_envio$$, '42501', 'DELETE de reintento_envio');
SELECT fe_reintentos_test.debe_fallar($$TRUNCATE fe.reintento_envio$$, '42501', 'TRUNCATE de reintento_envio');

-- ---------------------------------------------------------------------
-- Tenant B: no ve ni cambia las de A, ni inserta con el tenant de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '56000000-0000-0000-0000-00000000000b', false);
DO $$
DECLARE filas int;
BEGIN
  IF EXISTS (SELECT 1 FROM fe.reintento_envio) THEN RAISE EXCEPTION 'B no debía ver reintentos de A'; END IF;
  UPDATE fe.reintento_envio SET alertado_en = now() WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a01';
  GET DIAGNOSTICS filas = ROW_COUNT;
  IF filas <> 0 THEN RAISE EXCEPTION 'B no debía cambiar el reintento de A'; END IF;
END $$;
INSERT INTO fe.reintento_envio (comprobante_id, tenant_id, estado, intentos, ultimo_resultado, proximo_intento_en, vence_envio_en)
VALUES ('56000000-0000-0000-0000-0000000c0b01', '56000000-0000-0000-0000-00000000000b', 'PENDIENTE', 1, 'NO_ENVIADO',
        now() - interval '20 minutes', now() + interval '2 days');
SELECT fe_reintentos_test.debe_fallar($$
  INSERT INTO fe.reintento_envio (comprobante_id, tenant_id, estado, intentos, ultimo_resultado, proximo_intento_en, vence_envio_en)
  VALUES ('56000000-0000-0000-0000-0000000c0a02', '56000000-0000-0000-0000-00000000000a', 'PENDIENTE', 1, 'NO_ENVIADO', now(), now())$$,
  '42501', 'B inserta un reintento con el tenant de A');

-- ---------------------------------------------------------------------
-- Las funciones corren como org_lector: de todos los tenants, solo PENDIENTE, sin depender del tenant del contexto.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.reintento_envio) THEN RAISE EXCEPTION 'sin tenant no debía ver reintentos'; END IF;

  IF (SELECT array_agg(debido.comprobante_id ORDER BY debido.orden)
        FROM fe.reintentos_debidos(now(), 500) WITH ORDINALITY AS debido(comprobante_id, tenant_id, intentos, orden))
     <> ARRAY['56000000-0000-0000-0000-0000000c0b01', '56000000-0000-0000-0000-0000000c0a01']::uuid[] THEN
    RAISE EXCEPTION 'reintentos_debidos debía devolver solo los PENDIENTE debidos de A y B, el más antiguo primero';
  END IF;
  IF (SELECT count(*) FROM fe.reintentos_debidos(now(), 1)) <> 1 THEN
    RAISE EXCEPTION 'reintentos_debidos debía respetar el límite';
  END IF;
  IF (SELECT intentos FROM fe.reintentos_debidos(now(), 500) WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a01') <> 3 THEN
    RAISE EXCEPTION 'reintentos_debidos debía devolver los intentos';
  END IF;

  IF (SELECT array_agg(alerta.comprobante_id) FROM fe.reintentos_por_alertar(now(), 500) AS alerta)
     <> ARRAY['56000000-0000-0000-0000-0000000c0a02']::uuid[] THEN
    RAISE EXCEPTION 'reintentos_por_alertar debía devolver solo el PENDIENTE a menos de 24 h del plazo';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM fe.reintentos_por_alertar(now() + interval '2 days', 500)
                  WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0b01') THEN
    RAISE EXCEPTION 'a un día del plazo, el de B debía estar por alertar';
  END IF;
END $$;

-- El conteo cruza tenants: 2 PENDIENTE de A y 1 de B; ninguno vencido hasta marcar uno.
DO $$ BEGIN
  IF (SELECT row(pendientes, vencidos)::text FROM fe.reintentos_conteo()) <> '(3,0)' THEN
    RAISE EXCEPTION 'reintentos_conteo debía contar 3 PENDIENTE y 0 vencidos de A y B, sin el RESUELTO';
  END IF;
END $$;
SELECT set_config('app.tenant_id', '56000000-0000-0000-0000-00000000000b', false);
UPDATE fe.reintento_envio SET vencido = true, version = version + 1, modificado_en = now()
 WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0b01';
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF (SELECT row(pendientes, vencidos)::text FROM fe.reintentos_conteo()) <> '(3,1)' THEN
    RAISE EXCEPTION 'reintentos_conteo debía contar el vencido de B';
  END IF;
END $$;

-- Una alerta marcada ya no se devuelve.
SELECT set_config('app.tenant_id', '56000000-0000-0000-0000-00000000000a', false);
UPDATE fe.reintento_envio SET alertado_en = now(), version = version + 1, modificado_en = now()
 WHERE comprobante_id = '56000000-0000-0000-0000-0000000c0a02';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.reintentos_por_alertar(now(), 500)) THEN
    RAISE EXCEPTION 'una alerta marcada no debía volver a salir';
  END IF;
END $$;

-- Solo el rol de la aplicación ejecuta las funciones y lee la tabla.
SET ROLE fe_reintentos_test_sin_permiso;
SELECT fe_reintentos_test.debe_fallar($$SELECT * FROM fe.reintentos_debidos(now(), 10)$$, '42501', 'reintentos_debidos sin EXECUTE');
SELECT fe_reintentos_test.debe_fallar($$SELECT * FROM fe.reintentos_por_alertar(now(), 10)$$, '42501', 'reintentos_por_alertar sin EXECUTE');
SELECT fe_reintentos_test.debe_fallar($$SELECT * FROM fe.reintentos_conteo()$$, '42501', 'reintentos_conteo sin EXECUTE');
SELECT fe_reintentos_test.debe_fallar($$SELECT 1 FROM fe.reintento_envio$$, '42501', 'lectura de reintento_envio sin privilegio');

RESET ROLE;

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    IF has_function_privilege(rol, 'fe.reintentos_debidos(timestamptz, integer)', 'EXECUTE')
       OR has_function_privilege(rol, 'fe.reintentos_por_alertar(timestamptz, integer)', 'EXECUTE')
       OR has_function_privilege(rol, 'fe.reintentos_conteo()', 'EXECUTE') THEN
      RAISE EXCEPTION '% no debía ejecutar las funciones de reintentos', rol;
    END IF;
    IF has_table_privilege(rol, 'fe.reintento_envio', 'SELECT') OR has_table_privilege(rol, 'fe.reintento_envio', 'INSERT')
       OR has_table_privilege(rol, 'fe.reintento_envio', 'UPDATE') OR has_table_privilege(rol, 'fe.reintento_envio', 'DELETE') THEN
      RAISE EXCEPTION '% no debía tener acceso a fe.reintento_envio', rol;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
