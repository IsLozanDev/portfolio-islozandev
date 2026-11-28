-- Prueba de 02e_fe_entrega (spec 59). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con
-- db/ aplicado. Siembra como superusuario y evalúa con fe_entrega_test_app, sin BYPASSRLS y con los mismos privilegios
-- que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_entrega_test_app') THEN
    CREATE ROLE fe_entrega_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA fe TO fe_entrega_test_app;
GRANT SELECT, INSERT ON fe.entrega TO fe_entrega_test_app;

CREATE SCHEMA fe_entrega_test;
CREATE FUNCTION fe_entrega_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA fe_entrega_test TO fe_entrega_test_app;

-- ---------------------------------------------------------------------
-- Dos tenants con empresa, sucursal, emisor y una factura aceptada cada uno.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('59000000-0000-0000-0000-00000000000a', 'fe-entrega-a', 'FE entrega A', 'ACTIVO', 1),
  ('59000000-0000-0000-0000-00000000000b', 'fe-entrega-b', 'FE entrega B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('59000000-0000-0000-0000-0000000000a1', '59000000-0000-0000-0000-00000000000a', '20601234561', 'FE entrega A SAC', 1),
  ('59000000-0000-0000-0000-0000000000b1', '59000000-0000-0000-0000-00000000000b', '20512345678', 'FE entrega B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('59000000-0000-0000-0000-0000000005a1', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000000a1', 'PRI', 'Principal A', '0000', true, 1),
  ('59000000-0000-0000-0000-0000000005b1', '59000000-0000-0000-0000-00000000000b', '59000000-0000-0000-0000-0000000000b1', 'PRI', 'Principal B', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('59000000-0000-0000-0000-0000000e0a01', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '59000000-0000-0000-0000-0000000000f1', 'CONFIGURADO'),
  ('59000000-0000-0000-0000-0000000e0b01', '59000000-0000-0000-0000-00000000000b', '59000000-0000-0000-0000-0000000000b1',
   'SIMULADO', '59000000-0000-0000-0000-0000000000f1', 'CONFIGURADO');
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
VALUES
  ('59000000-0000-0000-0000-0000000c0a01', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000000a1',
   '59000000-0000-0000-0000-0000000005a1', '59000000-0000-0000-0000-0000000e0a01', '01', 'F001', 100, '2026-11-28', 'PEN', 'CONTADO',
   'RUC', '20100070970', 'COMERCIAL ANDINA SAC', 'GENERAL', 0.18, 100.00, 0, 0, 18.00, 118.00, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('a', 64)),
  ('59000000-0000-0000-0000-0000000c0b01', '59000000-0000-0000-0000-00000000000b', '59000000-0000-0000-0000-0000000000b1',
   '59000000-0000-0000-0000-0000000005b1', '59000000-0000-0000-0000-0000000e0b01', '03', 'B001', 1, '2026-11-28', 'PEN', 'CONTADO',
   'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00, 0, 0, 1.80, 11.80, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('b', 64));

SET ROLE fe_entrega_test_app;

-- ---------------------------------------------------------------------
-- Tenant A: una entrega automática y una manual; un mensaje no se registra dos veces.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '59000000-0000-0000-0000-00000000000a', false);

INSERT INTO fe.entrega (id, tenant_id, comprobante_id, mensaje_id, origen, destino_hash, con_xml, solicitado_por) VALUES
  ('59000000-0000-0000-0000-00000000e0a1', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000c0a01',
   '59000000-0000-0000-0000-0000000000a1', 'AUTOMATICA', 'sha256:andina', true, NULL),
  ('59000000-0000-0000-0000-00000000e0a2', '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000c0a01',
   '59000000-0000-0000-0000-0000000000a2', 'MANUAL', 'sha256:otro-correo', false, '59000000-0000-0000-0000-0000000000f1');

DO $$ BEGIN
  IF (SELECT array_agg(origen ORDER BY origen) FROM fe.entrega WHERE comprobante_id = '59000000-0000-0000-0000-0000000c0a01')
     <> ARRAY['AUTOMATICA', 'MANUAL']::varchar[] THEN
    RAISE EXCEPTION 'A debía leer sus dos entregas';
  END IF;
  IF (SELECT creado_en FROM fe.entrega WHERE id = '59000000-0000-0000-0000-00000000e0a1') IS NULL THEN
    RAISE EXCEPTION 'creado_en debía tomar now() por defecto';
  END IF;
END $$;

SELECT fe_entrega_test.debe_fallar($$
  INSERT INTO fe.entrega (id, tenant_id, comprobante_id, mensaje_id, origen, destino_hash, con_xml)
  VALUES (gen_random_uuid(), '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000c0a01',
          '59000000-0000-0000-0000-0000000000a1', 'AUTOMATICA', 'sha256:andina', true)$$,
  '23505', 'el mismo mensaje dos veces');
SELECT fe_entrega_test.debe_fallar($$
  INSERT INTO fe.entrega (id, tenant_id, comprobante_id, mensaje_id, origen, destino_hash, con_xml)
  VALUES (gen_random_uuid(), '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000c0a01',
          gen_random_uuid(), 'WHATSAPP', 'sha256:andina', true)$$,
  '23514', 'origen fuera de la lista');
SELECT fe_entrega_test.debe_fallar($$
  INSERT INTO fe.entrega (id, tenant_id, comprobante_id, mensaje_id, origen, destino_hash, con_xml)
  VALUES (gen_random_uuid(), '59000000-0000-0000-0000-00000000000a', gen_random_uuid(),
          gen_random_uuid(), 'MANUAL', 'sha256:andina', true)$$,
  '23503', 'entrega de un comprobante que no existe');

-- Sin UPDATE, DELETE ni TRUNCATE para la aplicación.
SELECT fe_entrega_test.debe_fallar($$UPDATE fe.entrega SET con_xml = false$$, '42501', 'UPDATE de entrega');
SELECT fe_entrega_test.debe_fallar($$DELETE FROM fe.entrega$$, '42501', 'DELETE de entrega');
SELECT fe_entrega_test.debe_fallar($$TRUNCATE fe.entrega$$, '42501', 'TRUNCATE de entrega');

-- ---------------------------------------------------------------------
-- Tenant B: no ve las entregas de A ni inserta con el tenant de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '59000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.entrega) THEN RAISE EXCEPTION 'B no debía ver entregas de A'; END IF;
END $$;
INSERT INTO fe.entrega (id, tenant_id, comprobante_id, mensaje_id, origen, destino_hash, con_xml)
VALUES (gen_random_uuid(), '59000000-0000-0000-0000-00000000000b', '59000000-0000-0000-0000-0000000c0b01',
        '59000000-0000-0000-0000-0000000000a1', 'AUTOMATICA', 'sha256:caja', true);
SELECT fe_entrega_test.debe_fallar($$
  INSERT INTO fe.entrega (id, tenant_id, comprobante_id, mensaje_id, origen, destino_hash, con_xml)
  VALUES (gen_random_uuid(), '59000000-0000-0000-0000-00000000000a', '59000000-0000-0000-0000-0000000c0a01',
          gen_random_uuid(), 'MANUAL', 'sha256:ajeno', true)$$,
  '42501', 'B inserta una entrega con el tenant de A');

SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.entrega) THEN RAISE EXCEPTION 'sin tenant no debía ver entregas'; END IF;
END $$;

-- El trigger rechaza UPDATE y DELETE aun para el dueño de la tabla, que no pasa por los privilegios.
RESET ROLE;
SELECT set_config('app.tenant_id', '59000000-0000-0000-0000-00000000000a', false);
SELECT fe_entrega_test.debe_fallar($$UPDATE fe.entrega SET con_xml = false WHERE id = '59000000-0000-0000-0000-00000000e0a1'$$,
  '23001', 'UPDATE de entrega por el dueño');
SELECT fe_entrega_test.debe_fallar($$DELETE FROM fe.entrega WHERE id = '59000000-0000-0000-0000-00000000e0a1'$$,
  '23001', 'DELETE de entrega por el dueño');

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
DECLARE rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    IF has_table_privilege(rol, 'fe.entrega', 'SELECT') OR has_table_privilege(rol, 'fe.entrega', 'INSERT')
       OR has_table_privilege(rol, 'fe.entrega', 'UPDATE') OR has_table_privilege(rol, 'fe.entrega', 'DELETE') THEN
      RAISE EXCEPTION '% no debía tener acceso a fe.entrega', rol;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
