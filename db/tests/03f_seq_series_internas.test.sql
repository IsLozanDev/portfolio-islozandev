-- Prueba de 03f_seq_series_internas (spec SP-13). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Como superusuario. Todo en una transacción que se revierte.
BEGIN;

INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('13f00000-0000-0000-0000-00000000000a', 'series-internas', 'Series internas', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('13f00000-0000-0000-0000-0000000000ea', '13f00000-0000-0000-0000-00000000000a', '20100000131', 'Series internas SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, es_principal, version) VALUES
  ('13f00000-0000-0000-0000-0000000000a1', '13f00000-0000-0000-0000-00000000000a', '13f00000-0000-0000-0000-0000000000ea', 'A1', 'Sucursal A1', true, 1);
INSERT INTO org.unidad_operativa (id, tenant_id, empresa_id, sucursal_id, tipo, codigo, nombre, version) VALUES
  ('13f00000-0000-0000-0000-000000000a11', '13f00000-0000-0000-0000-00000000000a', '13f00000-0000-0000-0000-0000000000ea',
   '13f00000-0000-0000-0000-0000000000a1', 'CAJA', 'CAJA-01', 'Caja 1', 1);
INSERT INTO seg.usuario (id, email, nombre, tipo, estado) VALUES
  ('13f00000-0000-0000-0000-000000000901', 'series.internas@gmail.com', 'Ana', 'INTERNO', 'ACTIVO');

CREATE FUNCTION pg_temp.insertar(p_tipo text, p_serie text, p_sucursal uuid, p_unidad uuid DEFAULT NULL) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO seq.serie (id, tenant_id, empresa_id, sucursal_id, unidad_id, tipo, serie, digitos, reinicio, ultimo_numero, creado_por, modificado_por)
  VALUES (gen_random_uuid(), '13f00000-0000-0000-0000-00000000000a', '13f00000-0000-0000-0000-0000000000ea', p_sucursal, p_unidad,
          p_tipo, p_serie, 4, 'NUNCA', 0, '13f00000-0000-0000-0000-000000000901', '13f00000-0000-0000-0000-000000000901');
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE;
END $$;

DO $$
DECLARE
  sucursal CONSTANT uuid := '13f00000-0000-0000-0000-0000000000a1';
  unidad   CONSTANT uuid := '13f00000-0000-0000-0000-000000000a11';
  caso     record;
  llegado  text;
BEGIN
  FOR caso IN
    SELECT * FROM (VALUES
      (1, 'pedido sin sucursal', 'PEDIDO', 'P001', NULL::uuid, NULL::uuid, '23514'),
      (2, 'compra con unidad', 'ORDEN_COMPRA', 'C001', sucursal, unidad, '23514'),
      (3, 'pedido de la sucursal', 'PEDIDO', 'P001', sucursal, NULL, 'ok'),
      (4, 'segundo pedido en la sucursal', 'PEDIDO', 'P002', sucursal, NULL, '23505'),
      (5, 'compra de la sucursal', 'ORDEN_COMPRA', 'C001', sucursal, NULL, 'ok'),
      (6, 'dos tickets en la sucursal', 'TICKET', 'T1', sucursal, NULL, 'ok'),
      (7, 'segundo ticket', 'TICKET', 'T2', sucursal, NULL, 'ok'),
      (8, 'tipo desconocido', 'RECIBO', 'R1', sucursal, NULL, '23514')
    ) AS casos (orden, nombre, tipo, serie, sucursal, unidad, esperado) ORDER BY orden
  LOOP
    llegado := pg_temp.insertar(caso.tipo, caso.serie, caso.sucursal, caso.unidad);
    IF llegado <> caso.esperado THEN
      RAISE EXCEPTION '%: esperaba %, llegó %', caso.nombre, caso.esperado, llegado;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
