-- Prueba de 02i_cfg_parametro_editable (spec 61). La ejecuta tools/migrar/test/db-esquemas.test.mjs después de las
-- demás, sobre la misma base. Siembra como superusuario y evalúa con cfg_test_app (sin BYPASSRLS).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cfg_test_app') THEN
    CREATE ROLE cfg_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA cfg, org TO cfg_test_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA cfg TO cfg_test_app;
GRANT SELECT ON ALL TABLES IN SCHEMA org TO cfg_test_app;
GRANT EXECUTE ON FUNCTION cfg.valor(varchar, uuid, uuid, uuid), cfg.versiones(uuid) TO cfg_test_app;

CREATE SCHEMA cfg_editable_test;
-- Valor efectivo como texto 'valor|origen' para el tenant de la prueba.
CREATE FUNCTION cfg_editable_test.ef(p_codigo text, p_empresa uuid, p_sucursal uuid) RETURNS text LANGUAGE sql AS $$
  SELECT v.valor::text || '|' || v.origen
    FROM cfg.valor(p_codigo, '61000000-0000-0000-0000-000000000001', p_empresa, p_sucursal) v;
$$;
CREATE FUNCTION cfg_editable_test.espera(obtenido text, esperado text, caso text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF obtenido IS DISTINCT FROM esperado THEN
    RAISE EXCEPTION '%: se esperaba % y llegó %', caso, esperado, obtenido;
  END IF;
END
$$;
CREATE FUNCTION cfg_editable_test.vt() RETURNS bigint LANGUAGE sql AS $$
  SELECT vt FROM cfg.versiones('61000000-0000-0000-0000-000000000001');
$$;
GRANT USAGE ON SCHEMA cfg_editable_test TO cfg_test_app;

-- ---------------------------------------------------------------------
-- Siembra (superusuario). Un tenant con dos empresas y dos sucursales.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('61000000-0000-0000-0000-000000000001', 'cfg-editable', 'Cfg editable', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('61000000-0000-0000-0000-000000000011', '61000000-0000-0000-0000-000000000001', '20610000001', 'Cfg editable Lima SAC', 1),
  ('61000000-0000-0000-0000-000000000012', '61000000-0000-0000-0000-000000000001', '20610000002', 'Cfg editable Cusco SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('61000000-0000-0000-0000-000000000101', '61000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000011',
   'LIMA', 'Lima centro', '0000', true, 1),
  ('61000000-0000-0000-0000-000000000201', '61000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000012',
   'CUSC', 'Cusco', '0000', true, 1);

INSERT INTO seg.producto (codigo, nombre) VALUES ('PLAT', 'Plataforma') ON CONFLICT (codigo) DO NOTHING;
INSERT INTO seg.usuario (id, email, nombre, tipo, estado) VALUES
  ('61000000-0000-0000-0000-000000000901', 'ana.cfg.editable@gmail.com', 'Ana', 'INTERNO', 'ACTIVO');

INSERT INTO cfg.parametro_def (codigo, producto_codigo, descripcion, tipo, valor_defecto, alcance_maximo) VALUES
  ('plat.prueba61.dias_gracia', 'PLAT', 'Días de gracia de la prueba', 'NUMERO', '7', 'TENANT'),
  ('plat.prueba61.sabado_habil', 'PLAT', 'Sábado hábil de la prueba', 'BOOLEANO', 'false', 'SUCURSAL');

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cfg.parametro_def WHERE NOT editable) THEN
    RAISE EXCEPTION 'las definiciones debían nacer editables';
  END IF;
END $$;

SET ROLE cfg_test_app;
SELECT set_config('app.tenant_id', '61000000-0000-0000-0000-000000000001', false);

-- ---------------------------------------------------------------------
-- Editable: la herencia de 01c sigue igual (sucursal, empresa, tenant, defecto).
-- ---------------------------------------------------------------------
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.dias_gracia', NULL, NULL), '7|DEFECTO', 'sin valores da el defecto');

INSERT INTO cfg.parametro_valor (id, tenant_id, codigo, alcance, valor, modificado_por) VALUES
  ('61000000-0000-0000-0000-00000000a001', '61000000-0000-0000-0000-000000000001', 'plat.prueba61.dias_gracia',
   'TENANT', '30', '61000000-0000-0000-0000-000000000901'),
  ('61000000-0000-0000-0000-00000000a002', '61000000-0000-0000-0000-000000000001', 'plat.prueba61.sabado_habil',
   'TENANT', 'false', '61000000-0000-0000-0000-000000000901');
INSERT INTO cfg.parametro_valor (id, tenant_id, codigo, alcance, empresa_id, valor, modificado_por) VALUES
  ('61000000-0000-0000-0000-00000000a003', '61000000-0000-0000-0000-000000000001', 'plat.prueba61.sabado_habil',
   'EMPRESA', '61000000-0000-0000-0000-000000000012', 'true', '61000000-0000-0000-0000-000000000901');
INSERT INTO cfg.parametro_valor (id, tenant_id, codigo, alcance, sucursal_id, valor, modificado_por) VALUES
  ('61000000-0000-0000-0000-00000000a004', '61000000-0000-0000-0000-000000000001', 'plat.prueba61.sabado_habil',
   'SUCURSAL', '61000000-0000-0000-0000-000000000101', 'true', '61000000-0000-0000-0000-000000000901');

SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.dias_gracia', NULL, NULL), '30|TENANT', 'editable resuelve el tenant');
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.sabado_habil', NULL, '61000000-0000-0000-0000-000000000101'), 'true|SUCURSAL', 'editable resuelve la sucursal');
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.sabado_habil', NULL, '61000000-0000-0000-0000-000000000201'), 'true|EMPRESA', 'editable resuelve la empresa derivada');
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.sabado_habil', NULL, NULL), 'false|TENANT', 'editable resuelve el tenant sin sucursal');

-- ---------------------------------------------------------------------
-- No editable: los valores guardados quedan sin efecto en todos los niveles y no se borran.
-- ---------------------------------------------------------------------
RESET ROLE;
UPDATE cfg.parametro_def SET editable = false WHERE codigo LIKE 'plat.prueba61.%';
SET ROLE cfg_test_app;

SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.dias_gracia', NULL, NULL), '7|DEFECTO', 'no editable ignora el tenant');
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.sabado_habil', NULL, '61000000-0000-0000-0000-000000000101'), 'false|DEFECTO', 'no editable ignora la sucursal');
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.sabado_habil', '61000000-0000-0000-0000-000000000012', NULL), 'false|DEFECTO', 'no editable ignora la empresa');
SELECT cfg_editable_test.espera((SELECT count(*)::text FROM cfg.parametro_valor), '4', 'los valores guardados siguen ahí');

-- vt sigue subiendo al fijar o borrar un valor de un no editable (restablecer se permite).
DO $$
DECLARE
  previa bigint := cfg_editable_test.vt();
BEGIN
  UPDATE cfg.parametro_valor SET valor = '45' WHERE id = '61000000-0000-0000-0000-00000000a001';
  IF cfg_editable_test.vt() <> previa + 1 THEN
    RAISE EXCEPTION 'cambiar un valor de un no editable debía subir la versión';
  END IF;
  DELETE FROM cfg.parametro_valor WHERE id = '61000000-0000-0000-0000-00000000a001';
  IF cfg_editable_test.vt() <> previa + 2 THEN
    RAISE EXCEPTION 'borrar un valor de un no editable debía subir la versión';
  END IF;
END $$;
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.dias_gracia', NULL, NULL), '7|DEFECTO', 'restablecido sigue en el defecto');

-- Volver a editable devuelve el efecto a los valores guardados.
RESET ROLE;
UPDATE cfg.parametro_def SET editable = true WHERE codigo = 'plat.prueba61.sabado_habil';
SET ROLE cfg_test_app;
SELECT cfg_editable_test.espera(cfg_editable_test.ef('plat.prueba61.sabado_habil', NULL, '61000000-0000-0000-0000-000000000101'), 'true|SUCURSAL', 'editable otra vez');

RESET ROLE;
SELECT set_config('app.tenant_id', '', false);
DROP SCHEMA cfg_editable_test CASCADE;
