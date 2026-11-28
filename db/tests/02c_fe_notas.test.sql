-- Prueba de 02c_fe_notas (spec 54). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con db/
-- aplicado. Siembra como superusuario y evalúa con fe_notas_test_app, sin BYPASSRLS y con los mismos privilegios que
-- la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_notas_test_app') THEN
    CREATE ROLE fe_notas_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA fe TO fe_notas_test_app;
GRANT SELECT, INSERT, UPDATE ON fe.comprobante TO fe_notas_test_app;

CREATE SCHEMA fe_notas_test;
CREATE FUNCTION fe_notas_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
-- Inserta un comprobante del tenant A con el tipo, la serie y los datos de nota que se le pasen.
CREATE FUNCTION fe_notas_test.insertar(id uuid, tipo text, serie text, numero bigint, origen uuid, tipo_nota text, motivo text) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                              adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                              total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud,
                              comprobante_origen_id, tipo_nota, motivo_nota)
  VALUES (id, '54000000-0000-0000-0000-00000000000a', '54000000-0000-0000-0000-0000000000a1', '54000000-0000-0000-0000-0000000005a1',
          '54000000-0000-0000-0000-0000000e0a01', tipo, serie, numero, '2026-11-28', 'PEN', 'CONTADO', 'RUC', '20512345671',
          'CLIENTE SAC', 'GENERAL', 0.18, 100.00, 0, 0, 18.00, 118.00, 'PENDIENTE_ENVIO', gen_random_uuid(), repeat('a', 64),
          origen, tipo_nota, motivo)
$$;
GRANT USAGE ON SCHEMA fe_notas_test TO fe_notas_test_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA fe_notas_test TO fe_notas_test_app;

-- ---------------------------------------------------------------------
-- Dos tenants con empresa, sucursal y emisor.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('54000000-0000-0000-0000-00000000000a', 'fe-notas-a', 'FE notas A', 'ACTIVO', 1),
  ('54000000-0000-0000-0000-00000000000b', 'fe-notas-b', 'FE notas B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('54000000-0000-0000-0000-0000000000a1', '54000000-0000-0000-0000-00000000000a', '20601234561', 'FE notas A SAC', 1),
  ('54000000-0000-0000-0000-0000000000b1', '54000000-0000-0000-0000-00000000000b', '20512345678', 'FE notas B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('54000000-0000-0000-0000-0000000005a1', '54000000-0000-0000-0000-00000000000a', '54000000-0000-0000-0000-0000000000a1', 'PRI', 'Principal A', '0000', true, 1),
  ('54000000-0000-0000-0000-0000000005b1', '54000000-0000-0000-0000-00000000000b', '54000000-0000-0000-0000-0000000000b1', 'PRI', 'Principal B', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('54000000-0000-0000-0000-0000000e0a01', '54000000-0000-0000-0000-00000000000a', '54000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '54000000-0000-0000-0000-0000000000f1', 'CONFIGURADO');

SET ROLE fe_notas_test_app;
SELECT set_config('app.tenant_id', '54000000-0000-0000-0000-00000000000a', false);

-- ---------------------------------------------------------------------
-- Tenant A: una factura aceptada y sus notas.
-- ---------------------------------------------------------------------
SELECT fe_notas_test.insertar('54000000-0000-0000-0000-0000000c0a01', '01', 'F001', 100, NULL, NULL, NULL);
UPDATE fe.comprobante SET estado = 'ACEPTADO', version = 2, modificado_en = now(), codigo_respuesta = '0', respondido_en = now()
 WHERE id = '54000000-0000-0000-0000-0000000c0a01';

SELECT fe_notas_test.insertar('54000000-0000-0000-0000-0000000c0a02', '07', 'F001', 1, '54000000-0000-0000-0000-0000000c0a01',
                              '01', 'Anulación de la operación');
SELECT fe_notas_test.insertar('54000000-0000-0000-0000-0000000c0a03', '08', 'FD01', 1, '54000000-0000-0000-0000-0000000c0a01',
                              '01', 'Intereses por mora');

-- Una nota exige origen, tipo y motivo; una factura no los lleva.
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '07', 'F001', 2, NULL, '01', 'Sin origen')$$,
  '23514', 'nota sin origen');
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '07', 'F001', 3, '54000000-0000-0000-0000-0000000c0a01', NULL, 'Sin tipo')$$,
  '23514', 'nota sin tipo de nota');
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '01', 'F001', 101, '54000000-0000-0000-0000-0000000c0a01', '01', 'Factura con origen')$$,
  '23514', 'factura con origen');
-- El motivo va de 5 a 250 caracteres.
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '07', 'F001', 4, '54000000-0000-0000-0000-0000000c0a01', '01', 'Anul')$$,
  '23514', 'motivo de 4 caracteres');
-- La serie de una nota es F### o B###; la factura sigue en F### y la boleta en B###.
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '07', 'X001', 5, '54000000-0000-0000-0000-0000000c0a01', '01', 'Serie inválida')$$,
  '23514', 'nota con serie que no es F ni B');
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '03', 'F001', 6, NULL, NULL, NULL)$$,
  '23514', 'boleta en serie F');
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '09', 'F001', 7, NULL, NULL, NULL)$$,
  '23514', 'tipo fuera de 01, 03, 07 y 08');
-- El origen existe.
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '07', 'F001', 8, '54000000-0000-0000-0000-0000000c0aff', '01', 'Origen inexistente')$$,
  '23503', 'nota con un origen que no existe');

-- TR-RN-022: el origen, el tipo y el motivo no cambian después de insertar, aunque la nota siga pendiente.
SELECT fe_notas_test.debe_fallar($$
  UPDATE fe.comprobante SET comprobante_origen_id = '54000000-0000-0000-0000-0000000c0a03'
   WHERE id = '54000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'cambiar el origen de una nota');
SELECT fe_notas_test.debe_fallar($$
  UPDATE fe.comprobante SET tipo_nota = '06' WHERE id = '54000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'cambiar el tipo de nota');
SELECT fe_notas_test.debe_fallar($$
  UPDATE fe.comprobante SET motivo_nota = 'Otro motivo' WHERE id = '54000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'cambiar el motivo');
-- La respuesta de SUNAT sí llega a una nota pendiente.
UPDATE fe.comprobante SET estado = 'ACEPTADO', version = 2, modificado_en = now(), codigo_respuesta = '0', respondido_en = now()
 WHERE id = '54000000-0000-0000-0000-0000000c0a02';

-- El bloqueo de la fila del origen no dispara el trigger de UPDATE de un aceptado.
DO $$ BEGIN
  PERFORM 1 FROM fe.comprobante WHERE id = '54000000-0000-0000-0000-0000000c0a01' FOR UPDATE;
  IF (SELECT count(*) FROM fe.comprobante WHERE comprobante_origen_id = '54000000-0000-0000-0000-0000000c0a01') <> 2 THEN
    RAISE EXCEPTION 'el origen debía tener dos notas';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Tenant B: no ve las notas de A ni emite una nota a nombre de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '54000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.comprobante) THEN
    RAISE EXCEPTION 'el tenant B no debía ver los comprobantes ni las notas del tenant A';
  END IF;
END $$;
SELECT fe_notas_test.debe_fallar($$
  SELECT fe_notas_test.insertar(gen_random_uuid(), '07', 'F001', 9, '54000000-0000-0000-0000-0000000c0a01', '01', 'Nota ajena')$$,
  '42501', 'nota con el tenant de otro');

RESET ROLE;
ROLLBACK;
