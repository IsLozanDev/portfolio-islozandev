-- Prueba de 01z_fe_representacion (spec 53). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra como superusuario y evalúa con fe_representacion_test_app, sin BYPASSRLS y con los mismos
-- privilegios que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_representacion_test_app') THEN
    CREATE ROLE fe_representacion_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA fe TO fe_representacion_test_app;
GRANT SELECT ON fe.comprobante TO fe_representacion_test_app;
GRANT SELECT, INSERT, UPDATE ON fe.representacion TO fe_representacion_test_app;

CREATE SCHEMA fe_representacion_test;
CREATE FUNCTION fe_representacion_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA fe_representacion_test TO fe_representacion_test_app;

-- ---------------------------------------------------------------------
-- Dos tenants con empresa, sucursal, emisor y una boleta cada uno.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('53000000-0000-0000-0000-00000000000a', 'fe-repr-a', 'FE representación A', 'ACTIVO', 1),
  ('53000000-0000-0000-0000-00000000000b', 'fe-repr-b', 'FE representación B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('53000000-0000-0000-0000-0000000000a1', '53000000-0000-0000-0000-00000000000a', '20601234561', 'FE representación A SAC', 1),
  ('53000000-0000-0000-0000-0000000000b1', '53000000-0000-0000-0000-00000000000b', '20512345678', 'FE representación B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('53000000-0000-0000-0000-0000000005a1', '53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000000a1', 'PRI', 'Principal A', '0000', true, 1),
  ('53000000-0000-0000-0000-0000000005b1', '53000000-0000-0000-0000-00000000000b', '53000000-0000-0000-0000-0000000000b1', 'PRI', 'Principal B', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('53000000-0000-0000-0000-0000000e0a01', '53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '53000000-0000-0000-0000-0000000000f1', 'CONFIGURADO'),
  ('53000000-0000-0000-0000-0000000e0b01', '53000000-0000-0000-0000-00000000000b', '53000000-0000-0000-0000-0000000000b1',
   'SIMULADO', '53000000-0000-0000-0000-0000000000f1', 'CONFIGURADO');
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
VALUES
  ('53000000-0000-0000-0000-0000000c0a01', '53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000000a1',
   '53000000-0000-0000-0000-0000000005a1', '53000000-0000-0000-0000-0000000e0a01', '03', 'B002', 125, '2026-11-25', 'PEN', 'CONTADO',
   'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 100.00, 0, 0, 18.00, 118.00, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('a', 64)),
  ('53000000-0000-0000-0000-0000000c0b01', '53000000-0000-0000-0000-00000000000b', '53000000-0000-0000-0000-0000000000b1',
   '53000000-0000-0000-0000-0000000005b1', '53000000-0000-0000-0000-0000000e0b01', '03', 'B001', 1, '2026-11-25', 'PEN', 'CONTADO',
   'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 100.00, 0, 0, 18.00, 118.00, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('b', 64));

SET ROLE fe_representacion_test_app;

-- ---------------------------------------------------------------------
-- Tenant A: una fila por comprobante y formato, que se reemplaza.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '53000000-0000-0000-0000-00000000000a', false);

INSERT INTO fe.representacion (tenant_id, comprobante_id, formato, huella, archivo_id) VALUES
  ('53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000c0a01', 'A4', repeat('1', 64), gen_random_uuid()),
  ('53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000c0a01', 'TICKET80', repeat('1', 64), gen_random_uuid());

SELECT fe_representacion_test.debe_fallar($q$
  INSERT INTO fe.representacion (tenant_id, comprobante_id, formato, huella, archivo_id)
  VALUES ('53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000c0a01', 'A4', repeat('2', 64), gen_random_uuid())$q$,
  '23505', 'segunda fila del mismo comprobante y formato');
SELECT fe_representacion_test.debe_fallar($q$
  INSERT INTO fe.representacion (tenant_id, comprobante_id, formato, huella, archivo_id)
  VALUES ('53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000c0a01', 'A5', repeat('2', 64), gen_random_uuid())$q$,
  '23514', 'formato fuera de la lista');
SELECT fe_representacion_test.debe_fallar($q$
  UPDATE fe.representacion SET huella = repeat('G', 64) WHERE formato = 'A4'$q$,
  '23514', 'huella que no es SHA-256 en hexadecimal');
SELECT fe_representacion_test.debe_fallar($q$
  UPDATE fe.representacion SET version = 0 WHERE formato = 'A4'$q$,
  '23514', 'versión menor que 1');
SELECT fe_representacion_test.debe_fallar($q$
  INSERT INTO fe.representacion (tenant_id, comprobante_id, formato, huella, archivo_id)
  VALUES ('53000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'A4', repeat('2', 64), gen_random_uuid())$q$,
  '23503', 'comprobante que no existe');

-- El reemplazo de la fila: nueva huella, nuevo archivo y la versión sube.
INSERT INTO fe.representacion (tenant_id, comprobante_id, formato, huella, archivo_id)
VALUES ('53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000c0a01', 'A4', repeat('2', 64), gen_random_uuid())
ON CONFLICT (tenant_id, comprobante_id, formato)
DO UPDATE SET huella = EXCLUDED.huella, archivo_id = EXCLUDED.archivo_id, generado_en = now(),
              version = fe.representacion.version + 1;
DO $$ BEGIN
  IF (SELECT version FROM fe.representacion WHERE formato = 'A4') <> 2
     OR (SELECT huella FROM fe.representacion WHERE formato = 'A4') <> repeat('2', 64) THEN
    RAISE EXCEPTION 'el reemplazo debía dejar la huella nueva y la versión 2';
  END IF;
END $$;

SELECT fe_representacion_test.debe_fallar($q$ DELETE FROM fe.representacion $q$, '42501', 'borrar una representación sin privilegio');

-- ---------------------------------------------------------------------
-- Tenant B: no ve ni reemplaza las filas de A, ni escribe a nombre de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '53000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.representacion) THEN
    RAISE EXCEPTION 'el tenant B no debía ver las representaciones del tenant A';
  END IF;
END $$;
UPDATE fe.representacion SET huella = repeat('3', 64);
SELECT fe_representacion_test.debe_fallar($q$
  INSERT INTO fe.representacion (tenant_id, comprobante_id, formato, huella, archivo_id)
  VALUES ('53000000-0000-0000-0000-00000000000a', '53000000-0000-0000-0000-0000000c0a01', 'TICKET80', repeat('3', 64), gen_random_uuid())$q$,
  '42501', 'representación con el tenant de otro');
INSERT INTO fe.representacion (tenant_id, comprobante_id, formato, huella, archivo_id)
VALUES ('53000000-0000-0000-0000-00000000000b', '53000000-0000-0000-0000-0000000c0b01', 'TICKET80', repeat('4', 64), gen_random_uuid());

RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.representacion WHERE huella = repeat('3', 64)) THEN
    RAISE EXCEPTION 'el tenant B no debía cambiar las representaciones del tenant A';
  END IF;
  IF (SELECT count(*) FROM fe.representacion) <> 3 THEN
    RAISE EXCEPTION 'debían quedar dos filas de A y una de B';
  END IF;
END $$;

-- Regla 8: anon y authenticated (solo en Supabase) no tocan fe.representacion.
DO $$
DECLARE
  rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    IF has_table_privilege(rol, 'fe.representacion', 'SELECT') THEN RAISE EXCEPTION '% no debía leer fe.representacion', rol; END IF;
  END LOOP;
END $$;

ROLLBACK;
