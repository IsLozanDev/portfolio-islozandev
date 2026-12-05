-- Prueba de 02l_rep (spec 80). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con db/
-- aplicado. Siembra como superusuario y evalúa con rep_test_app, sin BYPASSRLS y con los mismos privilegios que la
-- aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rep_test_app') THEN
    CREATE ROLE rep_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA rep, rep_plat, fe TO rep_test_app;
GRANT SELECT ON rep.definicion, rep_plat.comprobantes_emitidos, fe.comprobante TO rep_test_app;

-- ---------------------------------------------------------------------
-- La vista corre con los permisos de quien la consulta (TR-RNF-010) y no trae datos del adquirente.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
     WHERE c.oid = 'rep_plat.comprobantes_emitidos'::regclass AND c.relkind = 'v'
       AND c.reloptions @> ARRAY['security_invoker=true']
  ) THEN
    RAISE EXCEPTION 'rep_plat.comprobantes_emitidos debía tener security_invoker = true';
  END IF;
  IF (SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns
       WHERE table_schema = 'rep_plat' AND table_name = 'comprobantes_emitidos')
     <> 'tenant_id,sucursal_id,fecha_emision,tipo,serie,numero,moneda,estado,total_gravado,igv,total' THEN
    RAISE EXCEPTION 'la vista debía exponer las columnas del reporte de referencia, sin el adquirente';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Dos tenants con un comprobante cada uno; el B tiene dos.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('80000000-0000-0000-0000-00000000000a', 'rep-a', 'REP A', 'ACTIVO', 1),
  ('80000000-0000-0000-0000-00000000000b', 'rep-b', 'REP B', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-00000000000a', '20601234561', 'REP A SAC', 1),
  ('80000000-0000-0000-0000-0000000000b1', '80000000-0000-0000-0000-00000000000b', '20512345678', 'REP B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('80000000-0000-0000-0000-0000000005a1', '80000000-0000-0000-0000-00000000000a', '80000000-0000-0000-0000-0000000000a1', 'PRI', 'Principal A', '0000', true, 1),
  ('80000000-0000-0000-0000-0000000005b1', '80000000-0000-0000-0000-00000000000b', '80000000-0000-0000-0000-0000000000b1', 'PRI', 'Principal B', '0000', true, 1);
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, creado_por, estado) VALUES
  ('80000000-0000-0000-0000-0000000e0a01', '80000000-0000-0000-0000-00000000000a', '80000000-0000-0000-0000-0000000000a1',
   'SIMULADO', '80000000-0000-0000-0000-0000000000f1', 'CONFIGURADO'),
  ('80000000-0000-0000-0000-0000000e0b01', '80000000-0000-0000-0000-00000000000b', '80000000-0000-0000-0000-0000000000b1',
   'SIMULADO', '80000000-0000-0000-0000-0000000000f1', 'CONFIGURADO');

INSERT INTO fe.comprobante (id, tenant_id, empresa_id, sucursal_id, emisor_id, tipo, serie, numero, fecha_emision, moneda, forma_pago,
                            adquirente_tipo_doc, adquirente_numero, adquirente_nombre, regimen_igv, tasa_igv, total_gravado,
                            total_exonerado, total_inafecto, igv, total, estado, clave_idempotencia, huella_solicitud)
SELECT gen_random_uuid(), e.tenant_id, e.empresa_id, s.id, e.id, '01', 'F001', n, '2026-09-15', 'PEN', 'CONTADO',
       'RUC', '20512345678', 'CLIENTE SAC', 'GENERAL', 0.18, 100.00, 0, 0, 18.00, 118.00, 'PENDIENTE_ENVIO',
       gen_random_uuid(), repeat('a', 64)
  FROM fe.emisor e
  JOIN org.sucursal s ON s.tenant_id = e.tenant_id
  CROSS JOIN generate_series(1, 2) n
 WHERE e.id IN ('80000000-0000-0000-0000-0000000e0a01', '80000000-0000-0000-0000-0000000e0b01')
   AND (e.tenant_id = '80000000-0000-0000-0000-00000000000b' OR n = 1);

SET ROLE rep_test_app;

-- ---------------------------------------------------------------------
-- La RLS de fe.comprobante se aplica a través de la vista: cada tenant ve solo lo suyo, y sin tenant, nada.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '80000000-0000-0000-0000-00000000000a', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM rep_plat.comprobantes_emitidos) <> 1
     OR EXISTS (SELECT 1 FROM rep_plat.comprobantes_emitidos WHERE tenant_id <> '80000000-0000-0000-0000-00000000000a') THEN
    RAISE EXCEPTION 'el tenant A debía ver solo su comprobante por la vista';
  END IF;
END $$;

SELECT set_config('app.tenant_id', '80000000-0000-0000-0000-00000000000b', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM rep_plat.comprobantes_emitidos) <> 2
     OR EXISTS (SELECT 1 FROM rep_plat.comprobantes_emitidos WHERE tenant_id <> '80000000-0000-0000-0000-00000000000b') THEN
    RAISE EXCEPTION 'el tenant B debía ver solo sus dos comprobantes por la vista';
  END IF;
END $$;

SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM rep_plat.comprobantes_emitidos) THEN
    RAISE EXCEPTION 'sin app.tenant_id la vista no debía devolver filas';
  END IF;
END $$;

RESET ROLE;

-- ---------------------------------------------------------------------
-- Regla 8: ni PUBLIC, ni anon, ni authenticated leen rep ni rep_plat.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  rol text;
  esquema text;
  objeto text;
BEGIN
  FOREACH esquema IN ARRAY ARRAY['rep', 'rep_plat'] LOOP
    IF has_schema_privilege('public', esquema, 'USAGE') THEN
      RAISE EXCEPTION 'PUBLIC no debía tener USAGE en %', esquema;
    END IF;
  END LOOP;
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    FOREACH esquema IN ARRAY ARRAY['rep', 'rep_plat'] LOOP
      IF has_schema_privilege(rol, esquema, 'USAGE') THEN
        RAISE EXCEPTION '% no debía tener USAGE en %', rol, esquema;
      END IF;
    END LOOP;
    FOREACH objeto IN ARRAY ARRAY['rep.definicion', 'rep_plat.comprobantes_emitidos'] LOOP
      IF has_table_privilege(rol, objeto, 'SELECT') OR has_table_privilege(rol, objeto, 'INSERT')
         OR has_table_privilege(rol, objeto, 'UPDATE') OR has_table_privilege(rol, objeto, 'DELETE') THEN
        RAISE EXCEPTION '% no debía tener acceso a %', rol, objeto;
      END IF;
    END LOOP;
  END LOOP;
END $$;

ROLLBACK;
