-- Prueba de 03c_contrato_rest_accesos (spec SP-09). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Siembra como superusuario. Todo en una transacción que se revierte.

-- Siembra con current_date: en la zona de Perú, como la función.
SET timezone = 'America/Lima';

BEGIN;

-- ---------------------------------------------------------------------
-- Siembra: A (REST activa), B (REST vencida), C (REST activa con vigencia cumplida) y D (REST cancelada).
-- A tiene dos empresas: EA con las sucursales A1 y A2, y EB con A3. A4 está inactiva.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('09000000-0000-0000-0000-00000000000a', 'contrato-accesos-a', 'Contrato accesos A', 'ACTIVO', 1),
  ('09000000-0000-0000-0000-00000000000b', 'contrato-accesos-b', 'Contrato accesos B', 'ACTIVO', 1),
  ('09000000-0000-0000-0000-00000000000c', 'contrato-accesos-c', 'Contrato accesos C', 'ACTIVO', 1),
  ('09000000-0000-0000-0000-00000000000d', 'contrato-accesos-d', 'Contrato accesos D', 'ACTIVO', 1);
INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, vigente_hasta, version) VALUES
  ('09000000-0000-0000-0000-000000000c0a', '09000000-0000-0000-0000-00000000000a', 'REST', 'PRO', 'ACTIVA', NULL, 1),
  ('09000000-0000-0000-0000-000000000c0b', '09000000-0000-0000-0000-00000000000b', 'REST', 'PRO', 'VENCIDA', NULL, 1),
  ('09000000-0000-0000-0000-000000000c0c', '09000000-0000-0000-0000-00000000000c', 'REST', 'PRO', 'ACTIVA', current_date - 1, 1),
  ('09000000-0000-0000-0000-000000000c0d', '09000000-0000-0000-0000-00000000000d', 'REST', 'PRO', 'CANCELADA', NULL, 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('09000000-0000-0000-0000-0000000000ea', '09000000-0000-0000-0000-00000000000a', '20100000971', 'Contrato accesos EA SAC', 1),
  ('09000000-0000-0000-0000-0000000000eb', '09000000-0000-0000-0000-00000000000a', '20100000972', 'Contrato accesos EB SAC', 1),
  ('09000000-0000-0000-0000-0000000000ec', '09000000-0000-0000-0000-00000000000b', '20100000973', 'Contrato accesos B SAC', 1),
  ('09000000-0000-0000-0000-0000000000ed', '09000000-0000-0000-0000-00000000000c', '20100000974', 'Contrato accesos C SAC', 1),
  ('09000000-0000-0000-0000-0000000000ef', '09000000-0000-0000-0000-00000000000d', '20100000975', 'Contrato accesos D SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, es_principal, activo, version) VALUES
  ('09000000-0000-0000-0000-0000000000a1', '09000000-0000-0000-0000-00000000000a', '09000000-0000-0000-0000-0000000000ea', 'A1', 'Sucursal A1', true, true, 1),
  ('09000000-0000-0000-0000-0000000000a2', '09000000-0000-0000-0000-00000000000a', '09000000-0000-0000-0000-0000000000ea', 'A2', 'Sucursal A2', false, true, 1),
  ('09000000-0000-0000-0000-0000000000a3', '09000000-0000-0000-0000-00000000000a', '09000000-0000-0000-0000-0000000000eb', 'A3', 'Sucursal A3', true, true, 1),
  ('09000000-0000-0000-0000-0000000000a4', '09000000-0000-0000-0000-00000000000a', '09000000-0000-0000-0000-0000000000ea', 'A4', 'Sucursal A4', false, false, 1),
  ('09000000-0000-0000-0000-0000000000b1', '09000000-0000-0000-0000-00000000000b', '09000000-0000-0000-0000-0000000000ec', 'B1', 'Sucursal B1', true, true, 1),
  ('09000000-0000-0000-0000-0000000000c1', '09000000-0000-0000-0000-00000000000c', '09000000-0000-0000-0000-0000000000ed', 'C1', 'Sucursal C1', true, true, 1),
  ('09000000-0000-0000-0000-0000000000d1', '09000000-0000-0000-0000-00000000000d', '09000000-0000-0000-0000-0000000000ef', 'D1', 'Sucursal D1', true, true, 1);
INSERT INTO org.unidad_operativa (id, tenant_id, empresa_id, sucursal_id, tipo, codigo, nombre, activo, version) VALUES
  ('09000000-0000-0000-0000-000000000a21', '09000000-0000-0000-0000-00000000000a', '09000000-0000-0000-0000-0000000000ea', '09000000-0000-0000-0000-0000000000a2', 'CAJA', 'CAJA-01', 'Caja de A2', true, 1),
  ('09000000-0000-0000-0000-000000000a22', '09000000-0000-0000-0000-00000000000a', '09000000-0000-0000-0000-0000000000ea', '09000000-0000-0000-0000-0000000000a2', 'CAJA', 'CAJA-02', 'Caja inactiva de A2', false, 1);

INSERT INTO seg.producto (codigo, nombre) VALUES ('PLAT', 'Plataforma'), ('REST', 'SazónPOS') ON CONFLICT (codigo) DO NOTHING;
INSERT INTO seg.rol (id, tenant_id, producto_codigo, codigo, nombre, activo, obsoleto) VALUES
  ('09000000-0000-0000-0000-000000000d01', NULL, 'REST', 'REST_ACCESO_UNO', 'Rol uno', true, false),
  ('09000000-0000-0000-0000-000000000d02', NULL, 'REST', 'REST_ACCESO_DOS', 'Rol dos', true, false),
  ('09000000-0000-0000-0000-000000000d03', NULL, 'PLAT', 'PLAT_ACCESO', 'Rol de plataforma', true, false),
  ('09000000-0000-0000-0000-000000000d04', '09000000-0000-0000-0000-00000000000a', 'REST', 'REST_ADMIN_LOCAL', 'Imitación del administrador', true, false),
  ('09000000-0000-0000-0000-000000000d05', NULL, 'REST', 'REST_ACCESO_INACTIVO', 'Rol inactivo', false, false),
  ('09000000-0000-0000-0000-000000000d06', NULL, 'REST', 'REST_ACCESO_OBSOLETO', 'Rol obsoleto', true, true);
INSERT INTO seg.perfil (id, tenant_id, codigo, nombre) VALUES
  ('09000000-0000-0000-0000-000000000e01', '09000000-0000-0000-0000-00000000000a', 'PERFIL_ACCESO', 'Perfil de prueba');
INSERT INTO seg.perfil_rol (perfil_id, rol_id) VALUES
  ('09000000-0000-0000-0000-000000000e01', '09000000-0000-0000-0000-000000000d01'),
  ('09000000-0000-0000-0000-000000000e01', '09000000-0000-0000-0000-000000000d02'),
  ('09000000-0000-0000-0000-000000000e01', '09000000-0000-0000-0000-000000000d03');

INSERT INTO seg.permiso (codigo, producto_codigo, descripcion, obsoleto) VALUES
  ('rest.acceso.uno', 'REST', 'Permiso uno', false),
  ('rest.acceso.dos', 'REST', 'Permiso dos', false),
  ('rest.acceso.propio', 'REST', 'Permiso del rol propio', false),
  ('rest.acceso.obsoleto', 'REST', 'Permiso obsoleto', true),
  ('plat.acceso.uno', 'PLAT', 'Permiso de plataforma', false);
INSERT INTO seg.rol_permiso (rol_id, permiso_codigo) VALUES
  ('09000000-0000-0000-0000-000000000d01', 'rest.acceso.uno'),
  ('09000000-0000-0000-0000-000000000d01', 'rest.acceso.obsoleto'),
  ('09000000-0000-0000-0000-000000000d01', 'plat.acceso.uno'),
  ('09000000-0000-0000-0000-000000000d02', 'rest.acceso.dos'),
  ('09000000-0000-0000-0000-000000000d03', 'plat.acceso.uno'),
  ('09000000-0000-0000-0000-000000000d04', 'rest.acceso.propio'),
  ('09000000-0000-0000-0000-000000000d05', 'rest.acceso.dos'),
  ('09000000-0000-0000-0000-000000000d06', 'rest.acceso.dos');

-- Un usuario por caso: su id termina en 90NN, su membresía en fNN y su asignación en 10NN.
-- Cada elemento esperado es «sucursal:operativa:roles:permisos».
CREATE TEMP TABLE caso (
  numero text, nombre text, tenant text, usuario_estado text, membresia_estado text, rol text, perfil text, alcance text,
  empresa text, sucursal text, unidad text, desde date, hasta date, revocada boolean, esperado text[]
) ON COMMIT DROP;
INSERT INTO caso VALUES
  ('01', 'alcance tenant', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false,
   ARRAY['a1:t:REST_ACCESO_UNO:rest.acceso.uno', 'a2:t:REST_ACCESO_UNO:rest.acceso.uno', 'a3:t:REST_ACCESO_UNO:rest.acceso.uno', 'a4:f:REST_ACCESO_UNO:rest.acceso.uno']),
  ('02', 'alcance empresa', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'EMPRESA', 'ea', NULL, NULL, current_date, NULL, false,
   ARRAY['a1:t:REST_ACCESO_UNO:rest.acceso.uno', 'a2:t:REST_ACCESO_UNO:rest.acceso.uno', 'a4:f:REST_ACCESO_UNO:rest.acceso.uno']),
  ('03', 'alcance sucursal', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false,
   ARRAY['a1:t:REST_ACCESO_UNO:rest.acceso.uno']),
  ('04', 'alcance unidad', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'UNIDAD', NULL, NULL, 'a21', current_date, NULL, false,
   ARRAY['a2:t:REST_ACCESO_UNO:rest.acceso.uno']),
  ('05', 'perfil sin su PLAT', 'a', 'ACTIVO', 'ACTIVO', NULL, 'e01', 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false,
   ARRAY['a1:t:REST_ACCESO_DOS,REST_ACCESO_UNO:rest.acceso.dos,rest.acceso.uno']),
  ('06', 'unidad inactiva', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'UNIDAD', NULL, NULL, 'a22', current_date, NULL, false,
   ARRAY[]::text[]),
  ('07', 'sucursal inactiva', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'SUCURSAL', NULL, 'a4', NULL, current_date, NULL, false,
   ARRAY['a4:f:REST_ACCESO_UNO:rest.acceso.uno']),
  ('08', 'usuario bloqueado', 'a', 'BLOQUEADO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false,
   ARRAY[]::text[]),
  ('09', 'membresía suspendida', 'a', 'ACTIVO', 'SUSPENDIDO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false,
   ARRAY[]::text[]),
  ('10', 'asignación revocada', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, true,
   ARRAY[]::text[]),
  ('11', 'asignación vencida', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date - 2, current_date - 1, false,
   ARRAY[]::text[]),
  ('12', 'asignación futura', 'a', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date + 1, NULL, false,
   ARRAY[]::text[]),
  ('13', 'rol de plataforma', 'a', 'ACTIVO', 'ACTIVO', 'd03', NULL, 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false,
   ARRAY['a1:t::']),
  ('14', 'rol propio que imita', 'a', 'ACTIVO', 'ACTIVO', 'd04', NULL, 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false,
   ARRAY['a1:t::rest.acceso.propio']),
  ('15', 'rol inactivo', 'a', 'ACTIVO', 'ACTIVO', 'd05', NULL, 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false,
   ARRAY['a1:t::']),
  ('16', 'rol obsoleto', 'a', 'ACTIVO', 'ACTIVO', 'd06', NULL, 'SUCURSAL', NULL, 'a1', NULL, current_date, NULL, false,
   ARRAY['a1:t::']),
  ('17', 'suscripción vencida', 'b', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false,
   ARRAY['b1:f:REST_ACCESO_UNO:rest.acceso.uno']),
  ('18', 'suscripción cumplida', 'c', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false,
   ARRAY['c1:f:REST_ACCESO_UNO:rest.acceso.uno']),
  ('19', 'suscripción cancelada', 'd', 'ACTIVO', 'ACTIVO', 'd01', NULL, 'TENANT', NULL, NULL, NULL, current_date, NULL, false,
   ARRAY['d1:f:REST_ACCESO_UNO:rest.acceso.uno']);

CREATE FUNCTION pg_temp.id(p_sufijo text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('09000000-0000-0000-0000-' || lpad(p_sufijo, 12, '0'))::uuid $$;

INSERT INTO seg.usuario (id, email, nombre, tipo, estado)
SELECT pg_temp.id('90' || numero), 'caso' || numero || '.contratoaccesos@gmail.com', nombre, 'EXTERNO', usuario_estado FROM caso;
INSERT INTO seg.membresia (id, usuario_id, tenant_id, estado)
SELECT pg_temp.id('f' || numero), pg_temp.id('90' || numero), pg_temp.id(tenant), membresia_estado FROM caso;
INSERT INTO seg.asignacion (id, tenant_id, membresia_id, rol_id, perfil_id, alcance, empresa_id, sucursal_id, unidad_id,
                            vigente_desde, vigente_hasta, revocada_en, motivo_revocacion)
SELECT pg_temp.id('10' || numero), pg_temp.id(tenant), pg_temp.id('f' || numero), pg_temp.id(rol), pg_temp.id(perfil), alcance,
       pg_temp.id(empresa), pg_temp.id(sucursal), pg_temp.id(unidad), desde, hasta,
       CASE WHEN revocada THEN now() END, CASE WHEN revocada THEN 'Prueba' END
  FROM caso;
GRANT SELECT ON caso TO sazonpos_app;

-- La unión de los permisos rest.* sin unidad y con cada unidad activa. sazonpos_app no lee org: las unidades se copian.
CREATE TEMP TABLE unidad_activa ON COMMIT DROP AS
  SELECT sucursal_id, id FROM org.unidad_operativa WHERE activo AND id::text LIKE '09000000-%';
GRANT SELECT ON unidad_activa TO sazonpos_app;
CREATE FUNCTION pg_temp.permisos_de_plataforma(p_usuario uuid)
RETURNS TABLE (sucursal_id uuid, permiso_codigo varchar) LANGUAGE sql STABLE AS $$
  SELECT DISTINCT s.sucursal_id, p.permiso_codigo
    FROM contrato_rest.sucursales_accesibles(p_usuario) s
   CROSS JOIN LATERAL (SELECT NULL::uuid AS id
                       UNION ALL SELECT u.id FROM unidad_activa u WHERE u.sucursal_id = s.sucursal_id) unidad
   CROSS JOIN LATERAL contrato_rest.permisos_efectivos(p_usuario, s.sucursal_id, unidad.id) p
   WHERE p.permiso_codigo LIKE 'rest.%'
$$;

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
    llegado := ARRAY(SELECT concat_ws(':', right(a.sucursal_id::text, 2), a.operativa::text::"char",
                                       array_to_string(a.roles, ','), array_to_string(a.permisos, ','))
                       FROM contrato_rest.accesos_usuario(pg_temp.id('90' || fila.numero)) a ORDER BY 1);
    IF llegado IS DISTINCT FROM fila.esperado THEN
      RAISE EXCEPTION 'accesos_usuario, %: llegó %', fila.nombre, llegado;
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
    IF EXISTS (SELECT 1 FROM contrato_rest.accesos_usuario(fila.usuario)) THEN
      RAISE EXCEPTION 'accesos_usuario, %: devolvió filas', fila.nombre;
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 3. Donde la sucursal opera coincide con las funciones que usa el resto de la plataforma. accesos_usuario repite sus
--    condiciones: si una cambia y la otra no, falla aquí.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  fila       record;
  usuario    uuid;
  diferencia record;
BEGIN
  FOR fila IN SELECT * FROM caso ORDER BY numero LOOP
    PERFORM set_config('app.tenant_id', pg_temp.id(fila.tenant)::text, true);
    usuario := pg_temp.id('90' || fila.numero);

    SELECT * INTO diferencia FROM (
      (SELECT a.sucursal_id, unnest(a.roles) AS codigo FROM contrato_rest.accesos_usuario(usuario) a WHERE a.operativa
       EXCEPT SELECT r.sucursal_id, r.rol_codigo FROM contrato_rest.roles_usuario(usuario) r)
      UNION ALL
      (SELECT r.sucursal_id, r.rol_codigo FROM contrato_rest.roles_usuario(usuario) r
       EXCEPT SELECT a.sucursal_id, unnest(a.roles) FROM contrato_rest.accesos_usuario(usuario) a WHERE a.operativa)
    ) roles;
    IF FOUND THEN
      RAISE EXCEPTION 'accesos_usuario, %: roles distintos de roles_usuario: %', fila.nombre, diferencia;
    END IF;

    SELECT * INTO diferencia FROM (
      (SELECT a.sucursal_id, unnest(a.permisos) AS codigo FROM contrato_rest.accesos_usuario(usuario) a WHERE a.operativa
       EXCEPT SELECT e.sucursal_id, e.permiso_codigo FROM pg_temp.permisos_de_plataforma(usuario) e)
      UNION ALL
      (SELECT e.sucursal_id, e.permiso_codigo FROM pg_temp.permisos_de_plataforma(usuario) e
       EXCEPT SELECT a.sucursal_id, unnest(a.permisos) FROM contrato_rest.accesos_usuario(usuario) a WHERE a.operativa)
    ) permisos;
    IF FOUND THEN
      RAISE EXCEPTION 'accesos_usuario, %: permisos distintos de permisos_efectivos: %', fila.nombre, diferencia;
    END IF;
  END LOOP;
END $$;

RESET ROLE;

ROLLBACK;
