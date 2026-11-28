-- Prueba de 02d_not_adjuntos (spec 59). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con
-- db/ aplicado. Siembra como superusuario y evalúa con not_adjuntos_test_app, sin BYPASSRLS y con los mismos
-- privilegios que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'not_adjuntos_test_app') THEN
    CREATE ROLE not_adjuntos_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA ntf TO not_adjuntos_test_app;
GRANT SELECT, INSERT ON ntf.mensaje, ntf.mensaje_adjunto TO not_adjuntos_test_app;
GRANT SELECT ON ntf.plantilla TO not_adjuntos_test_app;

CREATE SCHEMA not_adjuntos_test;
CREATE FUNCTION not_adjuntos_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA not_adjuntos_test TO not_adjuntos_test_app;

-- ---------------------------------------------------------------------
-- Plantilla base CPE_EMITIDO: sin tenant, versión 1, activa, personalizable, con sus siete variables y un ejemplo
-- por variable.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF (SELECT count(*) FROM ntf.plantilla
       WHERE tenant_id IS NULL AND codigo = 'CPE_EMITIDO' AND version = 1 AND activa AND personalizable
         AND idioma = 'es' AND canal = 'CORREO' AND creado_por IS NULL) <> 1 THEN
    RAISE EXCEPTION 'debía existir la plantilla base CPE_EMITIDO';
  END IF;
  IF (SELECT jsonb_agg(variable->>'nombre' ORDER BY variable->>'nombre')
        FROM ntf.plantilla, jsonb_array_elements(variables) variable
       WHERE id = '59000000-0000-0000-0000-000000000001')
     <> '["fecha_emision","moneda","nombre_adquirente","razon_social_emisor","serie_numero","tipo","total"]'::jsonb THEN
    RAISE EXCEPTION 'CPE_EMITIDO debía declarar sus siete variables';
  END IF;
  IF EXISTS (SELECT 1 FROM ntf.plantilla, jsonb_array_elements(variables) variable
              WHERE id = '59000000-0000-0000-0000-000000000001' AND NOT variable ? 'ejemplo') THEN
    RAISE EXCEPTION 'cada variable de CPE_EMITIDO debía declarar su ejemplo';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Un mensaje por tenant, sembrado como superusuario.
-- ---------------------------------------------------------------------
INSERT INTO ntf.mensaje (id, tenant_id, plantilla_id, canal, destino, destino_hash, finalidad, asunto, cuerpo, clave_idempotencia, estado)
VALUES
  ('59000000-0000-0000-0000-0000000000a1', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-000000000001',
   'CORREO', 'contabilidad@andina.pe', 'sha256:andina', 'TRANSACCIONAL', 'Factura F001-00000100', '<p>Factura</p>',
   gen_random_uuid(), 'ENCOLADO'),
  ('59000000-0000-0000-0000-0000000000b1', '59000000-0000-0000-0000-00000000000b', '59000000-0000-0000-0000-000000000001',
   'CORREO', 'caja@otro.pe', 'sha256:otro', 'TRANSACCIONAL', 'Boleta B001-00000001', '<p>Boleta</p>',
   gen_random_uuid(), 'ENCOLADO');

SET ROLE not_adjuntos_test_app;

-- ---------------------------------------------------------------------
-- Tenant A: inserta y lee sus adjuntos en orden; el orden no se repite y empieza en 1.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '59000000-0000-0000-0000-00000000000a', false);

INSERT INTO ntf.mensaje_adjunto (mensaje_id, orden, tenant_id, archivo_id, nombre, mime) VALUES
  ('59000000-0000-0000-0000-0000000000a1', 1, '59000000-0000-0000-0000-00000000000a', gen_random_uuid(),
   '20601234561-01-F001-00000100.pdf', 'application/pdf'),
  ('59000000-0000-0000-0000-0000000000a1', 2, '59000000-0000-0000-0000-00000000000a', gen_random_uuid(),
   '20601234561-01-F001-00000100.xml', 'application/xml');

DO $$ BEGIN
  IF (SELECT array_agg(mime ORDER BY orden) FROM ntf.mensaje_adjunto WHERE mensaje_id = '59000000-0000-0000-0000-0000000000a1')
     <> ARRAY['application/pdf', 'application/xml']::varchar[] THEN
    RAISE EXCEPTION 'A debía leer sus dos adjuntos en orden';
  END IF;
END $$;

SELECT not_adjuntos_test.debe_fallar($$
  INSERT INTO ntf.mensaje_adjunto (mensaje_id, orden, tenant_id, archivo_id, nombre, mime)
  VALUES ('59000000-0000-0000-0000-0000000000a1', 2, '59000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'otro.pdf', 'application/pdf')$$,
  '23505', 'orden repetido');
SELECT not_adjuntos_test.debe_fallar($$
  INSERT INTO ntf.mensaje_adjunto (mensaje_id, orden, tenant_id, archivo_id, nombre, mime)
  VALUES ('59000000-0000-0000-0000-0000000000a1', 0, '59000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'cero.pdf', 'application/pdf')$$,
  '23514', 'orden cero');
SELECT not_adjuntos_test.debe_fallar($$
  INSERT INTO ntf.mensaje_adjunto (mensaje_id, orden, tenant_id, archivo_id, nombre, mime)
  VALUES (gen_random_uuid(), 1, '59000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'huerfano.pdf', 'application/pdf')$$,
  '23503', 'adjunto de un mensaje que no existe');

-- Sin UPDATE, DELETE ni TRUNCATE para la aplicación.
SELECT not_adjuntos_test.debe_fallar($$UPDATE ntf.mensaje_adjunto SET nombre = 'cambiado.pdf'$$, '42501', 'UPDATE de adjunto');
SELECT not_adjuntos_test.debe_fallar($$DELETE FROM ntf.mensaje_adjunto$$, '42501', 'DELETE de adjunto');
SELECT not_adjuntos_test.debe_fallar($$TRUNCATE ntf.mensaje_adjunto$$, '42501', 'TRUNCATE de adjunto');

-- ---------------------------------------------------------------------
-- Tenant B: no ve los adjuntos de A ni inserta con el tenant de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '59000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM ntf.mensaje_adjunto) THEN RAISE EXCEPTION 'B no debía ver adjuntos de A'; END IF;
END $$;
INSERT INTO ntf.mensaje_adjunto (mensaje_id, orden, tenant_id, archivo_id, nombre, mime)
VALUES ('59000000-0000-0000-0000-0000000000b1', 1, '59000000-0000-0000-0000-00000000000b', gen_random_uuid(),
        '20512345678-03-B001-00000001.pdf', 'application/pdf');
SELECT not_adjuntos_test.debe_fallar($$
  INSERT INTO ntf.mensaje_adjunto (mensaje_id, orden, tenant_id, archivo_id, nombre, mime)
  VALUES ('59000000-0000-0000-0000-0000000000a1', 3, '59000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'ajeno.pdf', 'application/pdf')$$,
  '42501', 'B inserta un adjunto con el tenant de A');

SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM ntf.mensaje_adjunto) THEN RAISE EXCEPTION 'sin tenant no debía ver adjuntos'; END IF;
END $$;

-- El trigger rechaza UPDATE y DELETE aun para el dueño de la tabla, que no pasa por los privilegios.
RESET ROLE;
SELECT set_config('app.tenant_id', '59000000-0000-0000-0000-00000000000a', false);
SELECT not_adjuntos_test.debe_fallar($$UPDATE ntf.mensaje_adjunto SET nombre = 'x.pdf' WHERE orden = 1$$,
  '23514', 'UPDATE de adjunto por el dueño');
SELECT not_adjuntos_test.debe_fallar($$DELETE FROM ntf.mensaje_adjunto WHERE orden = 1$$,
  '23514', 'DELETE de adjunto por el dueño');

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    IF has_table_privilege(rol, 'ntf.mensaje_adjunto', 'SELECT') OR has_table_privilege(rol, 'ntf.mensaje_adjunto', 'INSERT')
       OR has_table_privilege(rol, 'ntf.mensaje_adjunto', 'UPDATE') OR has_table_privilege(rol, 'ntf.mensaje_adjunto', 'DELETE') THEN
      RAISE EXCEPTION '% no debía tener acceso a ntf.mensaje_adjunto', rol;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
