-- Prueba de 03b_contrato_rest_roles (spec SP-07). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Siembra como superusuario. Todo en una transacción que se revierte.

-- Siembra con current_date: en la zona de Perú, como la función.
SET timezone = 'America/Lima';

BEGIN;

-- ---------------------------------------------------------------------
-- Siembra: A (REST activa), B (REST vencida) y C (REST activa con vigencia cumplida).
-- A tiene dos empresas: EA con las sucursales A1 y A2, y EB con A3. A4 está inactiva.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('07000000-0000-0000-0000-00000000000a', 'contrato-roles-a', 'Contrato roles A', 'ACTIVO', 1),
  ('07000000-0000-0000-0000-00000000000b', 'contrato-roles-b', 'Contrato roles B', 'ACTIVO', 1),
  ('07000000-0000-0000-0000-00000000000c', 'contrato-roles-c', 'Contrato roles C', 'ACTIVO', 1);
INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, vigente_hasta, version) VALUES
  ('07000000-0000-0000-0000-000000000c0a', '07000000-0000-0000-0000-00000000000a', 'REST', 'PRO', 'ACTIVA', NULL, 1),
  ('07000000-0000-0000-0000-000000000c0b', '07000000-0000-0000-0000-00000000000b', 'REST', 'PRO', 'VENCIDA', NULL, 1),
  ('07000000-0000-0000-0000-000000000c0c', '07000000-0000-0000-0000-00000000000c', 'REST', 'PRO', 'ACTIVA', current_date - 1, 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('07000000-0000-0000-0000-0000000000ea', '07000000-0000-0000-0000-00000000000a', '20100000071', 'Contrato roles EA SAC', 1),
  ('07000000-0000-0000-0000-0000000000eb', '07000000-0000-0000-0000-00000000000a', '20100000072', 'Contrato roles EB SAC', 1),
  ('07000000-0000-0000-0000-0000000000ec', '07000000-0000-0000-0000-00000000000b', '20100000073', 'Contrato roles B SAC', 1),
  ('07000000-0000-0000-0000-0000000000ed', '07000000-0000-0000-0000-00000000000c', '20100000074', 'Contrato roles C SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, es_principal, activo, version) VALUES
  ('07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-00000000000a', '07000000-0000-0000-0000-0000000000ea', 'A1', 'Sucursal A1', true, true, 1),
  ('07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-00000000000a', '07000000-0000-0000-0000-0000000000ea', 'A2', 'Sucursal A2', false, true, 1),
  ('07000000-0000-0000-0000-0000000000a3', '07000000-0000-0000-0000-00000000000a', '07000000-0000-0000-0000-0000000000eb', 'A3', 'Sucursal A3', true, true, 1),
  ('07000000-0000-0000-0000-0000000000a4', '07000000-0000-0000-0000-00000000000a', '07000000-0000-0000-0000-0000000000ea', 'A4', 'Sucursal A4', false, false, 1),
  ('07000000-0000-0000-0000-0000000000b1', '07000000-0000-0000-0000-00000000000b', '07000000-0000-0000-0000-0000000000ec', 'B1', 'Sucursal B1', true, true, 1),
  ('07000000-0000-0000-0000-0000000000c1', '07000000-0000-0000-0000-00000000000c', '07000000-0000-0000-0000-0000000000ed', 'C1', 'Sucursal C1', true, true, 1);
INSERT INTO org.unidad_operativa (id, tenant_id, empresa_id, sucursal_id, tipo, codigo, nombre, activo, version) VALUES
  ('07000000-0000-0000-0000-000000000a21', '07000000-0000-0000-0000-00000000000a', '07000000-0000-0000-0000-0000000000ea', '07000000-0000-0000-0000-0000000000a2', 'CAJA', 'CAJA-01', 'Caja de A2', true, 1),
  ('07000000-0000-0000-0000-000000000a22', '07000000-0000-0000-0000-00000000000a', '07000000-0000-0000-0000-0000000000ea', '07000000-0000-0000-0000-0000000000a2', 'CAJA', 'CAJA-02', 'Caja inactiva de A2', false, 1);

INSERT INTO seg.producto (codigo, nombre) VALUES ('PLAT', 'Plataforma'), ('REST', 'SazónPOS') ON CONFLICT (codigo) DO NOTHING;
INSERT INTO seg.rol (id, tenant_id, producto_codigo, codigo, nombre, activo, obsoleto) VALUES
  ('07000000-0000-0000-0000-000000000d01', NULL, 'REST', 'REST_PRUEBA_UNO', 'Rol uno', true, false),
  ('07000000-0000-0000-0000-000000000d02', NULL, 'REST', 'REST_PRUEBA_DOS', 'Rol dos', true, false),
  ('07000000-0000-0000-0000-000000000d03', NULL, 'PLAT', 'PLAT_PRUEBA', 'Rol de plataforma', true, false),
  ('07000000-0000-0000-0000-000000000d04', '07000000-0000-0000-0000-00000000000a', 'REST', 'REST_ADMIN_LOCAL', 'Imitación del administrador', true, false),
  ('07000000-0000-0000-0000-000000000d05', NULL, 'REST', 'REST_PRUEBA_INACTIVO', 'Rol inactivo', false, false),
  ('07000000-0000-0000-0000-000000000d06', NULL, 'REST', 'REST_PRUEBA_OBSOLETO', 'Rol obsoleto', true, true);
INSERT INTO seg.perfil (id, tenant_id, codigo, nombre) VALUES
  ('07000000-0000-0000-0000-000000000e01', '07000000-0000-0000-0000-00000000000a', 'PERFIL_PRUEBA', 'Perfil de prueba');
INSERT INTO seg.perfil_rol (perfil_id, rol_id) VALUES
  ('07000000-0000-0000-0000-000000000e01', '07000000-0000-0000-0000-000000000d01'),
  ('07000000-0000-0000-0000-000000000e01', '07000000-0000-0000-0000-000000000d02'),
  ('07000000-0000-0000-0000-000000000e01', '07000000-0000-0000-0000-000000000d03');

-- Un usuario por caso: su id termina en 90NN, su membresía en fNN y su asignación en 10NN.
CREATE TEMP TABLE caso (
  numero text, nombre text, tenant text, usuario_estado text, membresia_estado text, rol text, perfil text, alcance text,
  empresa text, sucursal text, unidad text, desde date, hasta date, revocada boolean, esperado text[]
) ON COMMIT DROP;
INSERT INTO caso VALUES
  ('01', 'alcance tenant',       'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT',   NULL, NULL, NULL, current_date, NULL, false, ARRAY['a1:REST_PRUEBA_UNO', 'a2:REST_PRUEBA_UNO', 'a3:REST_PRUEBA_UNO']),
  ('02', 'alcance empresa',      'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'EMPRESA',  'ea', NULL, NULL, current_date, NULL, false, ARRAY['a1:REST_PRUEBA_UNO', 'a2:REST_PRUEBA_UNO']),
  ('03', 'alcance sucursal',     'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false, ARRAY['a1:REST_PRUEBA_UNO']),
  ('04', 'alcance unidad',       'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'UNIDAD',   NULL, NULL, 'a21', current_date, NULL, false, ARRAY['a2:REST_PRUEBA_UNO']),
  ('05', 'perfil sin su PLAT',   'a', 'ACTIVO', 'ACTIVO', NULL, 'e01', 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false, ARRAY['a1:REST_PRUEBA_DOS', 'a1:REST_PRUEBA_UNO']),
  ('06', 'unidad inactiva',      'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'UNIDAD',   NULL, NULL, 'a22', current_date, NULL, false, ARRAY[]::text[]),
  ('07', 'sucursal inactiva',    'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'SUCURSAL', NULL, 'a4', NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('08', 'usuario bloqueado',    'a', 'BLOQUEADO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('09', 'membresía suspendida', 'a', 'ACTIVO', 'SUSPENDIDO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('10', 'asignación revocada',  'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, true, ARRAY[]::text[]),
  ('11', 'asignación vencida',   'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date - 2, current_date - 1, false, ARRAY[]::text[]),
  ('12', 'asignación futura',    'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date + 1, NULL, false, ARRAY[]::text[]),
  ('13', 'rol de plataforma',    'a', 'ACTIVO', 'ACTIVO', 'd03', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('14', 'rol propio que imita', 'a', 'ACTIVO', 'ACTIVO', 'd04', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('15', 'rol inactivo',         'a', 'ACTIVO', 'ACTIVO', 'd05', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('16', 'rol obsoleto',         'a', 'ACTIVO', 'ACTIVO', 'd06', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('17', 'suscripción vencida',  'b', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]),
  ('18', 'suscripción cumplida', 'c', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false, ARRAY[]::text[]);

CREATE FUNCTION pg_temp.id(p_sufijo text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('07000000-0000-0000-0000-' || lpad(p_sufijo, 12, '0'))::uuid $$;

INSERT INTO seg.usuario (id, email, nombre, tipo, estado)
SELECT pg_temp.id('90' || numero), 'caso' || numero || '.contratoroles@gmail.com', nombre, 'EXTERNO', usuario_estado FROM caso;
INSERT INTO seg.membresia (id, usuario_id, tenant_id, estado)
SELECT pg_temp.id('f' || numero), pg_temp.id('90' || numero), pg_temp.id(tenant), membresia_estado FROM caso;
INSERT INTO seg.asignacion (id, tenant_id, membresia_id, rol_id, perfil_id, alcance, empresa_id, sucursal_id, unidad_id,
                            vigente_desde, vigente_hasta, revocada_en, motivo_revocacion)
SELECT pg_temp.id('10' || numero), pg_temp.id(tenant), pg_temp.id('f' || numero), pg_temp.id(rol), pg_temp.id(perfil), alcance,
       pg_temp.id(empresa), pg_temp.id(sucursal), pg_temp.id(unidad), desde, hasta,
       CASE WHEN revocada THEN now() END, CASE WHEN revocada THEN 'Prueba' END
  FROM caso;
GRANT SELECT ON caso TO sazonpos_app;

SET LOCAL ROLE sazonpos_app;

-- ---------------------------------------------------------------------
-- 1. Cada caso con el tenant de su membresía.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  fila    record;
  llegado text[];
BEGIN
  FOR fila IN SELECT * FROM caso ORDER BY numero LOOP
    PERFORM set_config('app.tenant_id', pg_temp.id(fila.tenant)::text, true);
    llegado := ARRAY(SELECT right(r.sucursal_id::text, 2) || ':' || r.rol_codigo
                       FROM contrato_rest.roles_usuario(pg_temp.id('90' || fila.numero)) r ORDER BY 1);
    IF llegado IS DISTINCT FROM fila.esperado THEN
      RAISE EXCEPTION 'roles_usuario, %: llegó %', fila.nombre, llegado;
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 2. Sin tenant, con otro tenant y sin usuario: cero filas (RNF-010).
-- ---------------------------------------------------------------------
DO $$
DECLARE
  usuario_de_a CONSTANT uuid := pg_temp.id('9001');
  fila         record;
BEGIN
  FOR fila IN
    SELECT * FROM (VALUES
      ('sin tenant', '', usuario_de_a),
      ('otro tenant', pg_temp.id('c')::text, usuario_de_a),
      ('usuario NULL', pg_temp.id('a')::text, NULL)
    ) AS casos (nombre, tenant, usuario)
  LOOP
    PERFORM set_config('app.tenant_id', fila.tenant, true);
    IF EXISTS (SELECT 1 FROM contrato_rest.roles_usuario(fila.usuario)) THEN
      RAISE EXCEPTION 'roles_usuario, %: devolvió filas', fila.nombre;
    END IF;
  END LOOP;
END $$;

RESET ROLE;

ROLLBACK;
