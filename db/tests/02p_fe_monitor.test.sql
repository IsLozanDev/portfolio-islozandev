-- Prueba de 02p_fe_monitor (spec 57). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con
-- db/ aplicado. Siembra como superusuario 20 000 comprobantes de un año en cuatro sucursales de un tenant y otros
-- 20 000 en otro tenant, y revisa con EXPLAIN que la lista por estado, la lista por sucursal y los totales del monitor
-- (las consultas que arma el adaptador) usan los índices nuevos. Todo en una transacción que se revierte.

BEGIN;

INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('57000000-0000-0000-0000-00000000000a', 'fe-monitor-a', 'FE monitor A', 'ACTIVO', 1),
  ('57000000-0000-0000-0000-00000000000b', 'fe-monitor-b', 'FE monitor B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('57000000-0000-0000-0000-0000000000a1', '57000000-0000-0000-0000-00000000000a', '20601234561', 'FE monitor A SAC', 1),
  ('57000000-0000-0000-0000-0000000000b1', '57000000-0000-0000-0000-00000000000b', '20512345678', 'FE monitor B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version)
SELECT ('57000000-0000-0000-0000-0000000005' || empresa.letra || sucursal.numero)::uuid, empresa.tenant_id, empresa.id,
       'S' || sucursal.numero, 'Sucursal ' || sucursal.numero, lpad((sucursal.numero - 1)::text, 4, '0'), sucursal.numero = 1, 1
  FROM (VALUES ('a', '57000000-0000-0000-0000-00000000000a'::uuid, '57000000-0000-0000-0000-0000000000a1'::uuid),
               ('b', '57000000-0000-0000-0000-00000000000b'::uuid, '57000000-0000-0000-0000-0000000000b1'::uuid))
       AS empresa (letra, tenant_id, id)
 CROSS JOIN generate_series(1, 4) AS sucursal (numero);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('57000000-0000-0000-0000-0000000e0a01', '57000000-0000-0000-0000-00000000000a', '57000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '57000000-0000-0000-0000-0000000000f1', 'VERIFICADO'),
  ('57000000-0000-0000-0000-0000000e0b01', '57000000-0000-0000-0000-00000000000b', '57000000-0000-0000-0000-0000000000b1',
   'SIMULADO', '57000000-0000-0000-0000-0000000000f1', 'VERIFICADO');

-- Uno de cada 50 RECHAZADO y uno de cada 40 PENDIENTE_ENVIO, como en la operación real: casi todo se acepta.
INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
SELECT gen_random_uuid(), empresa.tenant_id, empresa.id,
       ('57000000-0000-0000-0000-0000000005' || empresa.letra || (1 + fila % 4))::uuid, empresa.emisor_id,
       '03', 'B001', fila, DATE '2026-12-01' - (fila % 365), 'PEN', 'CONTADO', 'DOC_0', '0', 'CLIENTES VARIOS', 'GENERAL', 0.18,
       10.00, 0, 0, 1.80, 11.80,
       CASE WHEN fila % 50 = 0 THEN 'RECHAZADO' WHEN fila % 40 = 1 THEN 'PENDIENTE_ENVIO' ELSE 'ACEPTADO' END,
       gen_random_uuid(), repeat('a', 64)
  FROM (VALUES ('a', '57000000-0000-0000-0000-00000000000a'::uuid, '57000000-0000-0000-0000-0000000000a1'::uuid,
                '57000000-0000-0000-0000-0000000e0a01'::uuid),
               ('b', '57000000-0000-0000-0000-00000000000b'::uuid, '57000000-0000-0000-0000-0000000000b1'::uuid,
                '57000000-0000-0000-0000-0000000e0b01'::uuid))
       AS empresa (letra, tenant_id, id, emisor_id)
 CROSS JOIN generate_series(1, 20000) AS fila;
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
  -- TR-CA-159: los rechazados de una semana, la página más reciente.
  plan := pg_temp.plan_de($q$
    SELECT id FROM fe.comprobante
     WHERE tenant_id = '57000000-0000-0000-0000-00000000000a'
       AND fecha_emision >= DATE '2026-11-24' AND fecha_emision <= DATE '2026-11-30' AND estado = 'RECHAZADO'
     ORDER BY fecha_emision DESC, id DESC LIMIT 20$q$);
  IF plan !~ 'ix_comprobante_monitor\M' THEN
    RAISE EXCEPTION 'la lista por estado no usa ix_comprobante_monitor: %', plan;
  END IF;

  plan := pg_temp.plan_de($q$
    SELECT id FROM fe.comprobante
     WHERE tenant_id = '57000000-0000-0000-0000-00000000000a' AND sucursal_id = '57000000-0000-0000-0000-0000000005a2'
       AND fecha_emision >= DATE '2026-11-01' AND fecha_emision <= DATE '2026-11-30'
     ORDER BY fecha_emision DESC, id DESC LIMIT 20$q$);
  IF plan NOT LIKE '%ix_comprobante_monitor_sucursal%' THEN
    RAISE EXCEPTION 'la lista por sucursal no usa ix_comprobante_monitor_sucursal: %', plan;
  END IF;

  plan := pg_temp.plan_de($q$
    SELECT estado, count(*) FROM fe.comprobante
     WHERE tenant_id = '57000000-0000-0000-0000-00000000000a'
       AND fecha_emision >= DATE '2026-11-01' AND fecha_emision <= DATE '2026-11-30'
     GROUP BY estado$q$);
  IF plan !~ 'ix_comprobante_monitor\M' OR plan LIKE '%Seq Scan%' THEN
    RAISE EXCEPTION 'los totales por estado no usan ix_comprobante_monitor: %', plan;
  END IF;
END $$;

ROLLBACK;
