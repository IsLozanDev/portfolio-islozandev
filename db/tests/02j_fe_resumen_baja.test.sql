-- Prueba de 02j_fe_resumen_baja (spec 55). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra como superusuario y evalúa con fe_resumen_test_app, sin BYPASSRLS y con los mismos
-- privilegios que la aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fe_resumen_test_app') THEN
    CREATE ROLE fe_resumen_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA fe TO fe_resumen_test_app;
GRANT SELECT, INSERT, UPDATE ON fe.comprobante, fe.resumen_diario, fe.comunicacion_baja, fe.solicitud_baja TO fe_resumen_test_app;
GRANT SELECT, INSERT ON fe.resumen_item TO fe_resumen_test_app;
GRANT SELECT ON fe.emisor TO fe_resumen_test_app;
GRANT EXECUTE ON FUNCTION fe.emisores_con_resumen_pendiente(), fe.comprobantes_sin_cdr(timestamptz, integer) TO fe_resumen_test_app;

CREATE SCHEMA fe_resumen_test;
CREATE FUNCTION fe_resumen_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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
GRANT USAGE ON SCHEMA fe_resumen_test TO fe_resumen_test_app;

-- ---------------------------------------------------------------------
-- Dos tenants. En A: 1 factura ACEPTADO, 2 boleta ACEPTADO, 3 boleta RESUMEN PENDIENTE_ENVIO, 4 boleta RESUMEN
-- ACEPTADO sin CDR y 5 factura INDIVIDUAL ACEPTADO sin CDR. En B: 1 boleta RESUMEN PENDIENTE_ENVIO.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('55000000-0000-0000-0000-00000000000a', 'fe-resumen-a', 'FE resumen A', 'ACTIVO', 1),
  ('55000000-0000-0000-0000-00000000000b', 'fe-resumen-b', 'FE resumen B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('55000000-0000-0000-0000-0000000000a1', '55000000-0000-0000-0000-00000000000a', '20601234561', 'FE resumen A SAC', 1),
  ('55000000-0000-0000-0000-0000000000b1', '55000000-0000-0000-0000-00000000000b', '20512345678', 'FE resumen B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('55000000-0000-0000-0000-0000000005a1', '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000000a1', 'PRI', 'Principal A', '0000', true, 1),
  ('55000000-0000-0000-0000-0000000005b1', '55000000-0000-0000-0000-00000000000b', '55000000-0000-0000-0000-0000000000b1', 'PRI', 'Principal B', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('55000000-0000-0000-0000-0000000e0a01', '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '55000000-0000-0000-0000-0000000000f1', 'VERIFICADO'),
  ('55000000-0000-0000-0000-0000000e0b01', '55000000-0000-0000-0000-00000000000b', '55000000-0000-0000-0000-0000000000b1',
   'SIMULADO', '55000000-0000-0000-0000-0000000000f1', 'VERIFICADO');

SELECT set_config('app.tenant_id', '55000000-0000-0000-0000-00000000000a', false);
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, modo_envio, estado, clave_idempotencia, huella_solicitud,
                            hash, codigo_respuesta, cdr_archivo_id, respondido_en)
SELECT ('55000000-0000-0000-0000-0000000c0a0' || fila.indice)::uuid, '55000000-0000-0000-0000-00000000000a',
       '55000000-0000-0000-0000-0000000000a1', '55000000-0000-0000-0000-0000000005a1', '55000000-0000-0000-0000-0000000e0a01',
       fila.tipo, fila.serie, fila.indice, '2026-12-04', 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00,
       0, 0, 1.80, 11.80, fila.modo, fila.estado, gen_random_uuid(), repeat(fila.indice::text, 64),
       CASE WHEN fila.estado = 'PENDIENTE_ENVIO' THEN NULL ELSE 'hash-' || fila.indice END,
       CASE WHEN fila.estado = 'PENDIENTE_ENVIO' THEN NULL ELSE '0' END,
       fila.cdr::uuid, CASE WHEN fila.estado = 'PENDIENTE_ENVIO' THEN NULL ELSE now() - interval '2 hours' END
  FROM (VALUES
    (1, '01', 'F001', 'INDIVIDUAL', 'ACEPTADO', '55000000-0000-0000-0000-00000000ad01'),
    (2, '03', 'B001', 'INDIVIDUAL', 'ACEPTADO', '55000000-0000-0000-0000-00000000ad02'),
    (3, '03', 'B001', 'RESUMEN', 'PENDIENTE_ENVIO', NULL),
    (4, '03', 'B001', 'RESUMEN', 'ACEPTADO', NULL),
    (5, '01', 'F001', 'INDIVIDUAL', 'ACEPTADO', NULL)
  ) AS fila (indice, tipo, serie, modo, estado, cdr);

SELECT set_config('app.tenant_id', '55000000-0000-0000-0000-00000000000b', false);
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, modo_envio, estado, clave_idempotencia, huella_solicitud)
VALUES ('55000000-0000-0000-0000-0000000c0b01', '55000000-0000-0000-0000-00000000000b', '55000000-0000-0000-0000-0000000000b1',
        '55000000-0000-0000-0000-0000000005b1', '55000000-0000-0000-0000-0000000e0b01', '03', 'B001', 1, '2026-12-04', 'PEN', 'CONTADO',
        'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00, 0, 0, 1.80, 11.80, 'RESUMEN', 'PENDIENTE_ENVIO', gen_random_uuid(),
        repeat('9', 64));

-- ---------------------------------------------------------------------
-- fe.emisores_con_resumen_pendiente: los dos emisores tienen una boleta RESUMEN sin resumen.
-- ---------------------------------------------------------------------
SET ROLE fe_resumen_test_app;
SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF (SELECT array_agg(pendiente.emisor_id ORDER BY pendiente.emisor_id) FROM fe.emisores_con_resumen_pendiente() pendiente)
     <> ARRAY['55000000-0000-0000-0000-0000000e0a01', '55000000-0000-0000-0000-0000000e0b01']::uuid[] THEN
    RAISE EXCEPTION 'emisores_con_resumen_pendiente debía dar los emisores de A y B';
  END IF;
END $$;

-- El barrido del CDR faltante solo toma la factura INDIVIDUAL sin CDR, no la boleta del resumen.
DO $$ BEGIN
  IF (SELECT array_agg(sin_cdr.comprobante_id) FROM fe.comprobantes_sin_cdr(now(), 100) sin_cdr)
     <> ARRAY['55000000-0000-0000-0000-0000000c0a05']::uuid[] THEN
    RAISE EXCEPTION 'comprobantes_sin_cdr no debía tomar comprobantes de modo RESUMEN';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Resumen con la boleta 3 (ADICIONAR) y la baja de la boleta 2 (ANULAR).
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '55000000-0000-0000-0000-00000000000a', false);
INSERT INTO fe.resumen_diario (id, tenant_id, empresa_id, emisor_id, fecha_emision, fecha_generacion, correlativo, identificador, estado, creado_en)
VALUES ('55000000-0000-0000-0000-0000000d0a01', '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000000a1',
        '55000000-0000-0000-0000-0000000e0a01', '2026-12-04', '2026-12-04', 1, 'RC-20261204-1', 'PENDIENTE', now());
INSERT INTO fe.solicitud_baja (id, tenant_id, comprobante_id, motivo, via, estado, resumen_id, solicitado_en)
VALUES ('55000000-0000-0000-0000-0000000ba001', '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000c0a02',
        'Error en el monto', 'RESUMEN', 'SOLICITADA', '55000000-0000-0000-0000-0000000d0a01', now());
INSERT INTO fe.resumen_item (resumen_id, comprobante_id, tenant_id, accion) VALUES
  ('55000000-0000-0000-0000-0000000d0a01', '55000000-0000-0000-0000-0000000c0a03', '55000000-0000-0000-0000-00000000000a', 'ADICIONAR'),
  ('55000000-0000-0000-0000-0000000d0a01', '55000000-0000-0000-0000-0000000c0a02', '55000000-0000-0000-0000-00000000000a', 'ANULAR');

-- Un comprobante no entra dos veces con ADICIONAR, ni en otro resumen.
INSERT INTO fe.resumen_diario (id, tenant_id, empresa_id, emisor_id, fecha_emision, fecha_generacion, correlativo, identificador, estado, creado_en)
VALUES ('55000000-0000-0000-0000-0000000d0a02', '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000000a1',
        '55000000-0000-0000-0000-0000000e0a01', '2026-12-04', '2026-12-04', 2, 'RC-20261204-2', 'PENDIENTE', now());
SELECT fe_resumen_test.debe_fallar($$
  INSERT INTO fe.resumen_item (resumen_id, comprobante_id, tenant_id, accion)
  VALUES ('55000000-0000-0000-0000-0000000d0a02', '55000000-0000-0000-0000-0000000c0a03', '55000000-0000-0000-0000-00000000000a', 'ADICIONAR')$$,
  '23505', 'el mismo comprobante con ADICIONAR en otro resumen');
SELECT fe_resumen_test.debe_fallar($$
  INSERT INTO fe.resumen_diario (id, tenant_id, empresa_id, emisor_id, fecha_emision, fecha_generacion, correlativo, identificador, estado, creado_en)
  VALUES (gen_random_uuid(), '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000000a1',
          '55000000-0000-0000-0000-0000000e0a01', '2026-12-04', '2026-12-04', 1, 'RC-20261204-1', 'PENDIENTE', now())$$,
  '23505', 'el mismo correlativo del emisor y la fecha');
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.resumen_item SET accion = 'MODIFICAR' WHERE resumen_id = '55000000-0000-0000-0000-0000000d0a01'$$,
  '42501', 'los ítems no se modifican');

-- Dos solicitudes vivas sobre el mismo comprobante fallan; una RECHAZADA libera el comprobante.
INSERT INTO fe.comunicacion_baja (id, tenant_id, empresa_id, emisor_id, fecha_emision, fecha_generacion, correlativo, identificador, estado, creado_en)
VALUES ('55000000-0000-0000-0000-0000000ca001', '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000000a1',
        '55000000-0000-0000-0000-0000000e0a01', '2026-12-04', '2026-12-05', 1, 'RA-20261205-1', 'PENDIENTE', now());
INSERT INTO fe.solicitud_baja (id, tenant_id, comprobante_id, motivo, via, estado, comunicacion_baja_id, solicitado_en)
VALUES ('55000000-0000-0000-0000-0000000ba002', '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000c0a01',
        'RUC del adquirente errado', 'BAJA', 'SOLICITADA', '55000000-0000-0000-0000-0000000ca001', now());
SELECT fe_resumen_test.debe_fallar($$
  INSERT INTO fe.solicitud_baja (id, tenant_id, comprobante_id, motivo, via, estado, solicitado_en)
  VALUES (gen_random_uuid(), '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000c0a01', 'Otra baja', 'BAJA', 'SOLICITADA', now())$$,
  '23505', 'dos solicitudes de baja vivas sobre el mismo comprobante');
SELECT fe_resumen_test.debe_fallar($$
  INSERT INTO fe.solicitud_baja (id, tenant_id, comprobante_id, motivo, via, estado, solicitado_en)
  VALUES (gen_random_uuid(), '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000c0a05', 'Baja', 'BAJA', 'SOLICITADA', now())$$,
  '23514', 'motivo de menos de 5 caracteres');
UPDATE fe.solicitud_baja SET estado = 'RECHAZADA', version = version + 1 WHERE id = '55000000-0000-0000-0000-0000000ba002';
INSERT INTO fe.solicitud_baja (id, tenant_id, comprobante_id, motivo, via, estado, solicitado_en)
VALUES (gen_random_uuid(), '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000c0a01', 'RUC del adquirente errado',
        'BAJA', 'SOLICITADA', now());
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.solicitud_baja SET estado = 'SOLICITADA' WHERE id = '55000000-0000-0000-0000-0000000ba002'$$,
  '23001', 'una solicitud RECHAZADA no cambia');

-- El ciclo del documento: PENDIENTE → ENVIADO (con ticket) → ACEPTADO, y desde ahí no cambia ni se borra.
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.comunicacion_baja SET estado = 'ENVIADO' WHERE id = '55000000-0000-0000-0000-0000000ca001'$$,
  '23514', 'ENVIADO sin ticket');
UPDATE fe.comunicacion_baja SET estado = 'ENVIADO', ticket = '202600000000001', enviado_en = now(), version = version + 1
 WHERE id = '55000000-0000-0000-0000-0000000ca001';
UPDATE fe.comunicacion_baja SET estado = 'ACEPTADO', codigo_respuesta = '0', respondido_en = now(), version = version + 1
 WHERE id = '55000000-0000-0000-0000-0000000ca001';
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.comunicacion_baja SET estado = 'RECHAZADO' WHERE id = '55000000-0000-0000-0000-0000000ca001'$$,
  '23001', 'una comunicación ACEPTADO no cambia');
SELECT fe_resumen_test.debe_fallar($$
  DELETE FROM fe.resumen_diario WHERE id = '55000000-0000-0000-0000-0000000d0a02'$$,
  '42501', 'DELETE de un resumen');

-- ---------------------------------------------------------------------
-- TR-RN-022: un aceptado solo pasa a ANULADO cambiando estado, version y modificado_en; un ANULADO no cambia más.
-- ---------------------------------------------------------------------
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.comprobante SET estado = 'ANULADO', codigo_respuesta = '9', version = version + 1
   WHERE id = '55000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'pasar a ANULADO cambiando otra columna');
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.comprobante SET estado = 'RECHAZADO', version = version + 1 WHERE id = '55000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'un aceptado no pasa a RECHAZADO');
UPDATE fe.comprobante SET estado = 'ANULADO', version = version + 1, modificado_en = now() WHERE id = '55000000-0000-0000-0000-0000000c0a02';
DO $$ BEGIN
  IF (SELECT estado FROM fe.comprobante WHERE id = '55000000-0000-0000-0000-0000000c0a02') <> 'ANULADO' THEN
    RAISE EXCEPTION 'un ACEPTADO debía pasar a ANULADO';
  END IF;
END $$;
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.comprobante SET estado = 'ACEPTADO', version = version + 1 WHERE id = '55000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'un ANULADO no vuelve a ACEPTADO');
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.comprobante SET version = version + 1, modificado_en = now() WHERE id = '55000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'un ANULADO no cambia');
SELECT fe_resumen_test.debe_fallar($$
  UPDATE fe.comprobante SET cdr_archivo_id = '55000000-0000-0000-0000-00000000ad99', version = version + 1
   WHERE id = '55000000-0000-0000-0000-0000000c0a02'$$,
  '23001', 'un ANULADO no completa el CDR');
-- La excepción del CDR recuperado (02h) sigue para un aceptado.
UPDATE fe.comprobante SET cdr_archivo_id = '55000000-0000-0000-0000-00000000ad05', version = version + 1, modificado_en = now()
 WHERE id = '55000000-0000-0000-0000-0000000c0a05';

-- ---------------------------------------------------------------------
-- Aislamiento: B no ve lo de A ni escribe con el tenant de A.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '55000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM fe.resumen_diario) OR EXISTS (SELECT 1 FROM fe.resumen_item)
     OR EXISTS (SELECT 1 FROM fe.comunicacion_baja) OR EXISTS (SELECT 1 FROM fe.solicitud_baja) THEN
    RAISE EXCEPTION 'el tenant B no debía ver los resúmenes ni las bajas de A';
  END IF;
END $$;
SELECT fe_resumen_test.debe_fallar($$
  INSERT INTO fe.resumen_diario (id, tenant_id, empresa_id, emisor_id, fecha_emision, fecha_generacion, correlativo, identificador, estado, creado_en)
  VALUES (gen_random_uuid(), '55000000-0000-0000-0000-00000000000a', '55000000-0000-0000-0000-0000000000a1',
          '55000000-0000-0000-0000-0000000e0a01', '2026-12-04', '2026-12-04', 9, 'RC-20261204-9', 'PENDIENTE', now())$$,
  '42501', 'insertar un resumen con el tenant de otro');
UPDATE fe.solicitud_baja SET estado = 'ACEPTADA' WHERE id = '55000000-0000-0000-0000-0000000ba001';

SELECT set_config('app.tenant_id', '55000000-0000-0000-0000-00000000000a', false);
DO $$ BEGIN
  IF (SELECT estado FROM fe.solicitud_baja WHERE id = '55000000-0000-0000-0000-0000000ba001') <> 'SOLICITADA' THEN
    RAISE EXCEPTION 'el tenant B no debía cambiar la solicitud de A';
  END IF;
END $$;

RESET ROLE;

-- anon y authenticated sin acceso (solo si existen: PostgreSQL plano no los trae).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    IF has_table_privilege('anon', 'fe.resumen_diario', 'SELECT') OR has_table_privilege('authenticated', 'fe.solicitud_baja', 'SELECT')
       OR has_function_privilege('anon', 'fe.emisores_con_resumen_pendiente()', 'EXECUTE') THEN
      RAISE EXCEPTION 'anon y authenticated no debían acceder a los resúmenes ni a las bajas';
    END IF;
  END IF;
END
$$;

ROLLBACK;
