-- Prueba de 02r_fe_tipo_cambio (spec 119). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra como superusuario y revisa los CHECK del tipo de cambio, que el trigger de inmutabilidad
-- no deja cambiarlo en un aceptado y que la consulta del registro de ventas usa ix_comprobante_monitor. Todo en una
-- transacción que se revierte.

BEGIN;

CREATE SCHEMA fe_tipo_cambio_test;
CREATE FUNCTION fe_tipo_cambio_test.debe_fallar(sentencia text, esperado text, caso text) RETURNS void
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

-- Un comprobante del tenant de prueba con la moneda, el tipo de cambio, el número y el estado dados.
CREATE FUNCTION fe_tipo_cambio_test.insertar(moneda text, tipo_cambio numeric, numero integer, estado text) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda,
                              tipo_cambio, forma_pago, adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv,
                              tasa_igv, total_gravado, total_exonerado, total_inafecto, igv, total, estado,
                              clave_idempotencia, huella_solicitud)
  VALUES (('11900000-0000-0000-0000-0000000c00' || lpad(numero::text, 2, '0'))::uuid, '11900000-0000-0000-0000-00000000000a',
          '11900000-0000-0000-0000-0000000000a1', '11900000-0000-0000-0000-0000000005a1', '11900000-0000-0000-0000-0000000e0a01',
          '01', 'F001', numero, DATE '2026-11-20', moneda, tipo_cambio, 'CONTADO', 'RUC', '20512345671', 'CLIENTE SAC', 'GENERAL',
          0.18, 100.00, 0, 0, 18.00, 118.00, estado, gen_random_uuid(), repeat('c', 64));
$$;

INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('11900000-0000-0000-0000-00000000000a', 'fe-tipo-cambio', 'FE tipo de cambio', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('11900000-0000-0000-0000-0000000000a1', '11900000-0000-0000-0000-00000000000a', '20601234561', 'FE tipo de cambio SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('11900000-0000-0000-0000-0000000005a1', '11900000-0000-0000-0000-00000000000a', '11900000-0000-0000-0000-0000000000a1',
   'PRI', 'Principal', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('11900000-0000-0000-0000-0000000e0a01', '11900000-0000-0000-0000-00000000000a', '11900000-0000-0000-0000-0000000000a1',
   'SIMULADO', '11900000-0000-0000-0000-0000000000f1', 'VERIFICADO');

DO $$
BEGIN
  -- USD con tipo de cambio, USD sin él (emitido antes del spec 119) y PEN sin él: entran.
  PERFORM fe_tipo_cambio_test.insertar('USD', 3.750, 1, 'ACEPTADO');
  PERFORM fe_tipo_cambio_test.insertar('USD', NULL, 2, 'ACEPTADO');
  PERFORM fe_tipo_cambio_test.insertar('PEN', NULL, 3, 'ACEPTADO');
  IF (SELECT tipo_cambio FROM fe.comprobante WHERE numero = 1 AND tenant_id = '11900000-0000-0000-0000-00000000000a') <> 3.750 THEN
    RAISE EXCEPTION 'el tipo de cambio no quedó con tres decimales';
  END IF;

  PERFORM fe_tipo_cambio_test.debe_fallar($q$SELECT fe_tipo_cambio_test.insertar('PEN', 3.750, 4, 'ACEPTADO')$q$, '23514', 'PEN con tipo de cambio');
  PERFORM fe_tipo_cambio_test.debe_fallar($q$SELECT fe_tipo_cambio_test.insertar('USD', 0, 5, 'ACEPTADO')$q$, '23514', 'tipo de cambio cero');
  PERFORM fe_tipo_cambio_test.debe_fallar($q$SELECT fe_tipo_cambio_test.insertar('USD', -3.5, 6, 'ACEPTADO')$q$, '23514', 'tipo de cambio negativo');

  -- TR-RN-022: el tipo de cambio de un aceptado no cambia, ni para corregirlo ni para completarlo.
  PERFORM fe_tipo_cambio_test.debe_fallar(
    $q$UPDATE fe.comprobante SET tipo_cambio = 3.800 WHERE numero = 1 AND tenant_id = '11900000-0000-0000-0000-00000000000a'$q$,
    '23001', 'corregir el tipo de cambio de un aceptado');
  PERFORM fe_tipo_cambio_test.debe_fallar(
    $q$UPDATE fe.comprobante SET tipo_cambio = 3.800 WHERE numero = 2 AND tenant_id = '11900000-0000-0000-0000-00000000000a'$q$,
    '23001', 'completar el tipo de cambio de un USD anterior');
END $$;

-- Volumen para que el planificador elija índice: 20 000 comprobantes de un año.
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
SELECT gen_random_uuid(), '11900000-0000-0000-0000-00000000000a', '11900000-0000-0000-0000-0000000000a1',
       '11900000-0000-0000-0000-0000000005a1', '11900000-0000-0000-0000-0000000e0a01', '03', 'B001', fila,
       DATE '2026-12-01' - (fila % 365), 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18, 10.00, 0, 0, 1.80, 11.80,
       CASE WHEN fila % 50 = 0 THEN 'RECHAZADO' ELSE 'ACEPTADO' END, gen_random_uuid(), repeat('a', 64)
  FROM generate_series(1, 20000) AS fila;
ANALYZE fe.comprobante;

CREATE FUNCTION pg_temp.plan_de(consulta text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  linea text;
  plan text := '';
BEGIN
  FOR linea IN EXECUTE 'EXPLAIN (FORMAT TEXT) ' || consulta LOOP
    plan := plan || linea || chr(10);
  END LOOP;
  RETURN plan;
END
$$;

DO $$
DECLARE
  plan text;
BEGIN
  -- La consulta del periodo que arma LecturaRegistroVentasTypeOrm.
  plan := pg_temp.plan_de($q$
    SELECT comprobante.id FROM fe.comprobante comprobante
      LEFT JOIN fe.comprobante origen ON origen.id = comprobante.comprobante_origen_id AND origen.tenant_id = comprobante.tenant_id
     WHERE comprobante.tenant_id = '11900000-0000-0000-0000-00000000000a' AND comprobante.empresa_id = '11900000-0000-0000-0000-0000000000a1'
       AND comprobante.fecha_emision >= DATE '2026-11-01' AND comprobante.fecha_emision <= DATE '2026-11-30'
       AND comprobante.estado IN ('ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES', 'ANULADO')
     ORDER BY comprobante.fecha_emision, comprobante.tipo, comprobante.serie, comprobante.numero, comprobante.id$q$);
  IF plan !~ 'ix_comprobante_monitor\M' OR plan ~ 'Seq Scan on comprobante comprobante' THEN
    RAISE EXCEPTION 'la consulta del registro de ventas no usa ix_comprobante_monitor: %', plan;
  END IF;
END $$;

ROLLBACK;
