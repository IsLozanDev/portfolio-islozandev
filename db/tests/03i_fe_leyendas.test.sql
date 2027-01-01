-- Prueba de 03i_fe_leyendas (spec SP-16). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con
-- db/ aplicado. Siembra como superusuario y revisa el valor por defecto, el CHECK y que el trigger de inmutabilidad no
-- deja cambiar las leyendas. Todo en una transacción que se revierte.

BEGIN;

CREATE SCHEMA fe_leyendas_test;
CREATE FUNCTION fe_leyendas_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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

-- Una boleta exonerada del tenant de prueba con el número y las leyendas dados.
CREATE FUNCTION fe_leyendas_test.insertar(numero integer, leyendas varchar(4)[]) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda,
                              forma_pago, adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv,
                              total_gravado, total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia,
                              huella_solicitud, leyendas)
  VALUES (gen_random_uuid(), '16000000-0000-0000-0000-00000000000a', '16000000-0000-0000-0000-0000000000a1',
          '16000000-0000-0000-0000-0000000005a1', '16000000-0000-0000-0000-0000000e0a01', '03', 'B001', numero,
          DATE '2026-12-31', 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 0, 50.00, 0, 0, 50.00,
          'ACEPTADO', gen_random_uuid(), repeat('c', 64), leyendas);
$$;

INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('16000000-0000-0000-0000-00000000000a', 'fe-leyendas', 'FE leyendas', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('16000000-0000-0000-0000-0000000000a1', '16000000-0000-0000-0000-00000000000a', '20601234561', 'FE leyendas SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('16000000-0000-0000-0000-0000000005a1', '16000000-0000-0000-0000-00000000000a', '16000000-0000-0000-0000-0000000000a1',
   'PRI', 'Principal', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('16000000-0000-0000-0000-0000000e0a01', '16000000-0000-0000-0000-00000000000a', '16000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '16000000-0000-0000-0000-0000000000f1', 'VERIFICADO');

DO $$
BEGIN
  PERFORM fe_leyendas_test.insertar(1, '{2001,2002}');
  PERFORM fe_leyendas_test.insertar(2, '{}');
  PERFORM fe_leyendas_test.debe_fallar($q$SELECT fe_leyendas_test.insertar(3, '{2007}')$q$, '23514', 'leyenda fuera de la lista');
  PERFORM fe_leyendas_test.debe_fallar($q$SELECT fe_leyendas_test.insertar(4, NULL)$q$, '23502', 'leyendas nulas');

  -- TR-RN-022: las leyendas de un aceptado no cambian.
  PERFORM fe_leyendas_test.debe_fallar(
    $q$UPDATE fe.comprobante SET leyendas = '{}' WHERE numero = 1 AND tenant_id = '16000000-0000-0000-0000-00000000000a'$q$,
    '23001', 'quitar las leyendas de un aceptado');
  PERFORM fe_leyendas_test.debe_fallar(
    $q$UPDATE fe.comprobante SET leyendas = '{2001}' WHERE numero = 2 AND tenant_id = '16000000-0000-0000-0000-00000000000a'$q$,
    '23001', 'agregar leyendas a un aceptado');
END $$;

ROLLBACK;
