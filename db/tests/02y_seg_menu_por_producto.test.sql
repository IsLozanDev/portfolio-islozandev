-- Prueba de 02y_seg_menu_por_producto (spec SP-03). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Siembra como superusuario y evalúa con seg_menu_test_app, sin BYPASSRLS, como corre la
-- función en la aplicación. Todo en una transacción que se revierte.

-- Siembra con current_date: en la zona de Perú, como la api (fechaLocal) y las funciones (01i).
SET timezone = 'America/Lima';

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'seg_menu_test_app') THEN
    CREATE ROLE seg_menu_test_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA seg, org TO seg_menu_test_app;
GRANT SELECT ON ALL TABLES IN SCHEMA seg, org TO seg_menu_test_app;

-- ---------------------------------------------------------------------
-- Rosa tiene un rol REST y uno PLAT en el tenant; REST está suscrito.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('03000000-0000-0000-0000-000000000001', 'menu-tenant', 'Menú tenant', 'ACTIVO', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('03000000-0000-0000-0000-000000000011', '03000000-0000-0000-0000-000000000001', '20100000031', 'Menú SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('03000000-0000-0000-0000-000000000101', '03000000-0000-0000-0000-000000000001', '03000000-0000-0000-0000-000000000011',
   'PRINCIPAL', 'Principal', '0000', true, 1);
INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version) VALUES
  ('03000000-0000-0000-0000-000000000c01', '03000000-0000-0000-0000-000000000001', 'REST', 'PRO', 'ACTIVA', 1);

INSERT INTO seg.producto (codigo, nombre) VALUES ('PLAT', 'Plataforma'), ('REST', 'SazónPOS') ON CONFLICT (codigo) DO NOTHING;
INSERT INTO seg.permiso (codigo, producto_codigo, descripcion, alcance_minimo) VALUES
  ('rest.menusp.ver', 'REST', 'Permiso REST de prueba', 'SUCURSAL'),
  ('plat.menusp.ver', 'PLAT', 'Permiso PLAT de prueba', 'TENANT');
INSERT INTO seg.modulo (id, producto_codigo, codigo, nombre) VALUES
  ('03000000-0000-0000-0000-000000000a01', 'REST', 'menusp', 'Módulo REST'),
  ('03000000-0000-0000-0000-000000000a02', 'PLAT', 'menusp', 'Módulo PLAT');
INSERT INTO seg.opcion (id, modulo_id, padre_id, codigo, nombre, ruta) VALUES
  ('03000000-0000-0000-0000-000000000b01', '03000000-0000-0000-0000-000000000a01', NULL, 'rest.menusp', 'Raíz REST', NULL),
  ('03000000-0000-0000-0000-000000000b02', '03000000-0000-0000-0000-000000000a01', '03000000-0000-0000-0000-000000000b01',
   'rest.menusp.pantalla', 'Pantalla REST', '/rest'),
  ('03000000-0000-0000-0000-000000000b03', '03000000-0000-0000-0000-000000000a02', NULL, 'plat.menusp', 'Pantalla PLAT', '/plat');
INSERT INTO seg.opcion_permiso (opcion_id, permiso_codigo) VALUES
  ('03000000-0000-0000-0000-000000000b02', 'rest.menusp.ver'),
  ('03000000-0000-0000-0000-000000000b03', 'plat.menusp.ver');
INSERT INTO seg.rol (id, tenant_id, producto_codigo, codigo, nombre) VALUES
  ('03000000-0000-0000-0000-000000000d01', '03000000-0000-0000-0000-000000000001', 'REST', 'REST_MENUSP', 'Rol REST'),
  ('03000000-0000-0000-0000-000000000d02', '03000000-0000-0000-0000-000000000001', 'PLAT', 'PLAT_MENUSP', 'Rol PLAT');
INSERT INTO seg.rol_permiso (rol_id, permiso_codigo) VALUES
  ('03000000-0000-0000-0000-000000000d01', 'rest.menusp.ver'),
  ('03000000-0000-0000-0000-000000000d02', 'plat.menusp.ver');
INSERT INTO seg.usuario (id, email, nombre, tipo, estado) VALUES
  ('03000000-0000-0000-0000-000000000901', 'rosa.menusp@gmail.com', 'Rosa', 'EXTERNO', 'ACTIVO');
INSERT INTO seg.membresia (id, usuario_id, tenant_id, estado) VALUES
  ('03000000-0000-0000-0000-000000000f01', '03000000-0000-0000-0000-000000000901', '03000000-0000-0000-0000-000000000001', 'ACTIVO');
INSERT INTO seg.asignacion (id, tenant_id, membresia_id, rol_id, alcance, vigente_desde) VALUES
  ('03000000-0000-0000-0000-000000001001', '03000000-0000-0000-0000-000000000001', '03000000-0000-0000-0000-000000000f01',
   '03000000-0000-0000-0000-000000000d01', 'TENANT', current_date),
  ('03000000-0000-0000-0000-000000001002', '03000000-0000-0000-0000-000000000001', '03000000-0000-0000-0000-000000000f01',
   '03000000-0000-0000-0000-000000000d02', 'TENANT', current_date);

SET LOCAL ROLE seg_menu_test_app;
SELECT set_config('app.tenant_id', '03000000-0000-0000-0000-000000000001', true);

-- Cada opción trae su producto, también la raíz que entra solo por ser ancestro.
DO $$
DECLARE
  obtenido text[] := ARRAY(
    SELECT producto_codigo || ':' || codigo
      FROM seg.menu_usuario('03000000-0000-0000-0000-000000000901', '03000000-0000-0000-0000-000000000001',
                            '03000000-0000-0000-0000-000000000101') ORDER BY 1);
BEGIN
  IF obtenido IS DISTINCT FROM ARRAY['PLAT:plat.menusp', 'REST:rest.menusp', 'REST:rest.menusp.pantalla'] THEN
    RAISE EXCEPTION 'producto de cada opción: llegó %', obtenido;
  END IF;
END $$;

-- La función recreada sigue fuera del alcance de la Data API (regla 8).
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) privilegio JOIN pg_roles r ON r.oid = privilegio.grantee
              WHERE p.oid = 'seg.menu_usuario(uuid, uuid, uuid, uuid)'::regprocedure AND r.rolname IN ('anon', 'authenticated')) THEN
    RAISE EXCEPTION 'menu_usuario no debía conceder nada a anon ni authenticated';
  END IF;
END $$;

ROLLBACK;
