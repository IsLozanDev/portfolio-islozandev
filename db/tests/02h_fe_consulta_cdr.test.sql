-- Prueba de 02h_fe_consulta_cdr (spec 56b). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra como superusuario y evalúa con fe_consulta_cdr_test_app, sin BYPASSRLS y con los mismos
-- privilegios que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_consulta_cdr_test_app') THEN
    CREATE ROLE fe_consulta_cdr_test_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_consulta_cdr_test_sin_permiso') THEN
    CREATE ROLE fe_consulta_cdr_test_sin_permiso NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA fe TO fe_consulta_cdr_test_app, fe_consulta_cdr_test_sin_permiso;
GRANT SELECT, INSERT, UPDATE ON fe.comprobante, fe.reintento_envio TO fe_consulta_cdr_test_app;
GRANT SELECT, INSERT ON fe.envio TO fe_consulta_cdr_test_app;
GRANT EXECUTE ON FUNCTION fe.comprobantes_sin_cdr(timestamptz, integer) TO fe_consulta_cdr_test_app;

CREATE SCHEMA fe_consulta_cdr_test;
CREATE FUNCTION fe_consulta_cdr_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA fe_consulta_cdr_test TO fe_consulta_cdr_test_app, fe_consulta_cdr_test_sin_permiso;

-- ---------------------------------------------------------------------
-- Dos tenants. En A: 1 ACEPTADO sin CDR (hace 1 h), 2 ACEPTADO sin CDR (hace 2 h, ya consultado), 3 RECHAZADO sin
-- CDR, 4 ACEPTADO con CDR, 5 PENDIENTE_ENVIO y 6 ACEPTADO sin CDR respondido hace 1 min. En B: 1 ACEPTADO sin CDR.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('56b00000-0000-0000-0000-00000000000a', 'fe-consulta-cdr-a', 'FE consulta CDR A', 'ACTIVO', 1),
  ('56b00000-0000-0000-0000-00000000000b', 'fe-consulta-cdr-b', 'FE consulta CDR B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('56b00000-0000-0000-0000-0000000000a1', '56b00000-0000-0000-0000-00000000000a', '20601234561', 'FE consulta A SAC', 1),
  ('56b00000-0000-0000-0000-0000000000b1', '56b00000-0000-0000-0000-00000000000b', '20512345678', 'FE consulta B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('56b00000-0000-0000-0000-0000000005a1', '56b00000-0000-0000-0000-00000000000a', '56b00000-0000-0000-0000-0000000000a1', 'PRI', 'Principal A', '0000', true, 1),
  ('56b00000-0000-0000-0000-0000000005b1', '56b00000-0000-0000-0000-00000000000b', '56b00000-0000-0000-0000-0000000000b1', 'PRI', 'Principal B', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('56b00000-0000-0000-0000-0000000e0a01', '56b00000-0000-0000-0000-00000000000a', '56b00000-0000-0000-0000-0000000000a1',
   'SIMULADO', '56b00000-0000-0000-0000-0000000000f1', 'CONFIGURADO'),
  ('56b00000-0000-0000-0000-0000000e0b01', '56b00000-0000-0000-0000-00000000000b', '56b00000-0000-0000-0000-0000000000b1',
   'SIMULADO', '56b00000-0000-0000-0000-0000000000f1', 'CONFIGURADO');

SELECT set_config('app.tenant_id', '56b00000-0000-0000-0000-00000000000a', false);
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud,
                            hash, codigo_respuesta, cdr_archivo_id, respondido_en)
SELECT ('56b00000-0000-0000-0000-0000000c0a0' || fila.numero)::uuid, '56b00000-0000-0000-0000-00000000000a',
       '56b00000-0000-0000-0000-0000000000a1', '56b00000-0000-0000-0000-0000000005a1', '56b00000-0000-0000-0000-0000000e0a01',
       '01', 'F001', fila.numero, '2026-11-27', 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00,
       0, 0, 1.80, 11.80, fila.estado, gen_random_uuid(), repeat(fila.numero::text, 64),
       CASE WHEN fila.estado = 'PENDIENTE_ENVIO' THEN NULL ELSE 'hash-' || fila.numero END,
       CASE WHEN fila.estado = 'PENDIENTE_ENVIO' THEN NULL ELSE '0' END,
       fila.cdr::uuid, fila.respondido_en
  FROM (VALUES
    (1, 'ACEPTADO', NULL, now() - interval '1 hour'),
    (2, 'ACEPTADO_CON_OBSERVACIONES', NULL, now() - interval '2 hours'),
    (3, 'RECHAZADO', NULL, now() - interval '3 hours'),
    (4, 'ACEPTADO', '56b00000-0000-0000-0000-00000000ad04', now() - interval '4 hours'),
    (5, 'PENDIENTE_ENVIO', NULL, NULL),
    (6, 'ACEPTADO', NULL, now() - interval '1 minute')
  ) AS fila (numero, estado, cdr, respondido_en);

SELECT set_config('app.tenant_id', '56b00000-0000-0000-0000-00000000000b', false);
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud,
                            hash, codigo_respuesta, respondido_en)
VALUES ('56b00000-0000-0000-0000-0000000c0b01', '56b00000-0000-0000-0000-00000000000b', '56b00000-0000-0000-0000-0000000000b1',
        '56b00000-0000-0000-0000-0000000005b1', '56b00000-0000-0000-0000-0000000e0b01', '01', 'F001', 1, '2026-11-27', 'PEN', 'CONTADO',
        'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00, 0, 0, 1.80, 11.80, 'ACEPTADO', gen_random_uuid(), repeat('9', 64),
        'hash-b1', '0', now() - interval '30 minutes');

SET ROLE fe_consulta_cdr_test_app;
SELECT set_config('app.tenant_id', '56b00000-0000-0000-0000-00000000000a', false);

-- ---------------------------------------------------------------------
-- Resultados nuevos de fe.envio y fe.reintento_envio.
-- ---------------------------------------------------------------------
INSERT INTO fe.envio (id, tenant_id, comprobante_id, intento, proveedor, resultado, codigo, enviado_en, duracion_ms) VALUES
  (gen_random_uuid(), '56b00000-0000-0000-0000-00000000000a', '56b00000-0000-0000-0000-0000000c0a05', 1, 'SUNAT', 'YA_REGISTRADO', '1033', now(), 120),
  (gen_random_uuid(), '56b00000-0000-0000-0000-00000000000a', '56b00000-0000-0000-0000-0000000c0a02', 2, 'SUNAT', 'CONSULTA_CDR', '0004', now() - interval '30 minutes', 80);
INSERT INTO fe.reintento_envio (comprobante_id, tenant_id, estado, intentos, ultimo_resultado, proximo_intento_en, vence_envio_en)
VALUES ('56b00000-0000-0000-0000-0000000c0a05', '56b00000-0000-0000-0000-00000000000a', 'PENDIENTE', 1, 'YA_REGISTRADO',
        now() + interval '1 hour', now() + interval '3 days');
SELECT fe_consulta_cdr_test.debe_fallar($$
  INSERT INTO fe.envio (id, tenant_id, comprobante_id, intento, proveedor, resultado, enviado_en)
  VALUES (gen_random_uuid(), '56b00000-0000-0000-0000-00000000000a', '56b00000-0000-0000-0000-0000000c0a05', 3, 'SUNAT', 'NO_EXISTE', now())$$,
  '23514', 'NO_EXISTE no es un resultado de fe.envio');
SELECT fe_consulta_cdr_test.debe_fallar($$
  UPDATE fe.reintento_envio SET ultimo_resultado = 'CONSULTA_CDR' WHERE comprobante_id = '56b00000-0000-0000-0000-0000000c0a05'$$,
  '23514', 'CONSULTA_CDR no es motivo de reintento');

-- ---------------------------------------------------------------------
-- Trigger: en un estado final solo se completa cdr_archivo_id o xml_archivo_id de NULL a un valor, una vez.
-- ---------------------------------------------------------------------
UPDATE fe.comprobante SET cdr_archivo_id = '56b00000-0000-0000-0000-00000000ad01', version = version + 1, modificado_en = now()
 WHERE id = '56b00000-0000-0000-0000-0000000c0a01';
DO $$ BEGIN
  IF (SELECT cdr_archivo_id FROM fe.comprobante WHERE id = '56b00000-0000-0000-0000-0000000c0a01')
     IS DISTINCT FROM '56b00000-0000-0000-0000-00000000ad01' THEN
    RAISE EXCEPTION 'un ACEPTADO sin CDR debía aceptar el CDR recuperado';
  END IF;
END $$;
UPDATE fe.comprobante SET xml_archivo_id = '56b00000-0000-0000-0000-00000000ae01', version = version + 1, modificado_en = now()
 WHERE id = '56b00000-0000-0000-0000-0000000c0a01';

SELECT fe_consulta_cdr_test.debe_fallar($$
  UPDATE fe.comprobante SET cdr_archivo_id = '56b00000-0000-0000-0000-00000000ad99', version = version + 1
   WHERE id = '56b00000-0000-0000-0000-0000000c0a01'$$,
  '23001', 'cambiar el CDR de un valor a otro');
SELECT fe_consulta_cdr_test.debe_fallar($$
  UPDATE fe.comprobante SET cdr_archivo_id = NULL WHERE id = '56b00000-0000-0000-0000-0000000c0a01'$$,
  '23001', 'borrar el CDR de un estado final');
SELECT fe_consulta_cdr_test.debe_fallar($$
  UPDATE fe.comprobante SET codigo_respuesta = '0001' WHERE id = '56b00000-0000-0000-0000-0000000c0a03'$$,
  '23001', 'cambiar otra columna de un estado final');
SELECT fe_consulta_cdr_test.debe_fallar($$
  UPDATE fe.comprobante SET cdr_archivo_id = '56b00000-0000-0000-0000-00000000ad03', estado = 'ACEPTADO'
   WHERE id = '56b00000-0000-0000-0000-0000000c0a03'$$,
  '23001', 'completar el CDR junto con otro cambio');
SELECT fe_consulta_cdr_test.debe_fallar($$
  UPDATE fe.comprobante SET version = version + 1, modificado_en = now() WHERE id = '56b00000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'subir la versión de un estado final sin completar nada');
SELECT fe_consulta_cdr_test.debe_fallar($$
  UPDATE fe.comprobante SET total = 99 WHERE id = '56b00000-0000-0000-0000-0000000c0a05'$$,
  '23001', 'PENDIENTE_ENVIO sigue sin cambiar el contenido');
SELECT fe_consulta_cdr_test.debe_fallar($$
  DELETE FROM fe.comprobante WHERE id = '56b00000-0000-0000-0000-0000000c0a01'$$,
  '42501', 'DELETE de un comprobante');

-- ---------------------------------------------------------------------
-- fe.comprobantes_sin_cdr corre como org_lector: de todos los tenants, solo aceptados sin CDR respondidos antes del
-- corte; primero los nunca consultados.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF (SELECT array_agg(sin_cdr.comprobante_id ORDER BY sin_cdr.orden)
        FROM fe.comprobantes_sin_cdr(now() - interval '10 minutes', 100) WITH ORDINALITY AS sin_cdr(comprobante_id, tenant_id, orden))
     <> ARRAY['56b00000-0000-0000-0000-0000000c0b01', '56b00000-0000-0000-0000-0000000c0a02']::uuid[] THEN
    RAISE EXCEPTION 'comprobantes_sin_cdr debía dar el de B (nunca consultado) y después el 2 de A, sin el RECHAZADO, el que ya tiene CDR, el pendiente ni el reciente';
  END IF;
  IF (SELECT count(*) FROM fe.comprobantes_sin_cdr(now(), 1)) <> 1 THEN
    RAISE EXCEPTION 'comprobantes_sin_cdr debía respetar el límite';
  END IF;
  IF (SELECT tenant_id FROM fe.comprobantes_sin_cdr(now() - interval '10 minutes', 100)
       WHERE comprobante_id = '56b00000-0000-0000-0000-0000000c0b01') <> '56b00000-0000-0000-0000-00000000000b' THEN
    RAISE EXCEPTION 'comprobantes_sin_cdr debía devolver el tenant de cada comprobante';
  END IF;
END $$;

-- Solo el rol de la aplicación ejecuta la función.
SET ROLE fe_consulta_cdr_test_sin_permiso;
SELECT fe_consulta_cdr_test.debe_fallar($$SELECT * FROM fe.comprobantes_sin_cdr(now(), 10)$$, '42501', 'comprobantes_sin_cdr sin EXECUTE');

RESET ROLE;

-- La URL del billConsultService está en el ítem SUNAT y su host en dominios_permitidos (anti-SSRF).
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM cat.catalogo_item i
     WHERE i.id = 'ca700000-0000-0000-0020-000000000003'
       AND i.atributos->>'url_consulta_produccion' = 'https://e-factura.sunat.gob.pe/ol-it-wsconscpegem/billConsultService'
       AND (i.atributos->'dominios_permitidos') ? substring(i.atributos->>'url_consulta_produccion' FROM '^https://([^/]+)/')
  ) THEN
    RAISE EXCEPTION 'el ítem SUNAT debía tener url_consulta_produccion con su host en dominios_permitidos';
  END IF;
END $$;

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_function_privilege('anon', 'fe.comprobantes_sin_cdr(timestamptz, integer)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'fe.comprobantes_sin_cdr(timestamptz, integer)', 'EXECUTE') THEN
      RAISE EXCEPTION 'anon y authenticated no debían ejecutar fe.comprobantes_sin_cdr';
    END IF;
  END IF;
END
$$;

ROLLBACK;
