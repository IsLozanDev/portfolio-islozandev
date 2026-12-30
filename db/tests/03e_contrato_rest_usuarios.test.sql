-- Prueba de 03e_contrato_rest_usuarios (spec SP-12b). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Siembra como superusuario. Todo en una transacción que se revierte.

-- Siembra con current_date: en la zona de Perú, como la función.
SET timezone = 'America/Lima';

BEGIN;

-- ---------------------------------------------------------------------
-- Siembra: A tiene REST activa con la empresa EA (A1 y A2) y la empresa EB (A3). B tiene REST activa. C no tiene REST.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('12b00000-0000-0000-0000-00000000000a', 'contrato-usuarios-a', 'Contrato usuarios A', 'ACTIVO', 1),
  ('12b00000-0000-0000-0000-00000000000b', 'contrato-usuarios-b', 'Contrato usuarios B', 'ACTIVO', 1),
  ('12b00000-0000-0000-0000-00000000000c', 'contrato-usuarios-c', 'Contrato usuarios C', 'ACTIVO', 1);
INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version) VALUES
  ('12b00000-0000-0000-0000-000000000c0a', '12b00000-0000-0000-0000-00000000000a', 'REST', 'PRO', 'ACTIVA', 1),
  ('12b00000-0000-0000-0000-000000000c0b', '12b00000-0000-0000-0000-00000000000b', 'REST', 'PRO', 'ACTIVA', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('12b00000-0000-0000-0000-0000000000ea', '12b00000-0000-0000-0000-00000000000a', '20100000981', 'Contrato usuarios EA SAC', 1),
  ('12b00000-0000-0000-0000-0000000000eb', '12b00000-0000-0000-0000-00000000000a', '20100000982', 'Contrato usuarios EB SAC', 1),
  ('12b00000-0000-0000-0000-0000000000ec', '12b00000-0000-0000-0000-00000000000b', '20100000983', 'Contrato usuarios B SAC', 1),
  ('12b00000-0000-0000-0000-0000000000ed', '12b00000-0000-0000-0000-00000000000c', '20100000984', 'Contrato usuarios C SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, es_principal, activo, version) VALUES
  ('12b00000-0000-0000-0000-0000000000a1', '12b00000-0000-0000-0000-00000000000a', '12b00000-0000-0000-0000-0000000000ea', 'A1', 'Sucursal A1', true, true, 1),
  ('12b00000-0000-0000-0000-0000000000a2', '12b00000-0000-0000-0000-00000000000a', '12b00000-0000-0000-0000-0000000000ea', 'A2', 'Sucursal A2', false, true, 1),
  ('12b00000-0000-0000-0000-0000000000a3', '12b00000-0000-0000-0000-00000000000a', '12b00000-0000-0000-0000-0000000000eb', 'A3', 'Sucursal A3', true, true, 1),
  ('12b00000-0000-0000-0000-0000000000b1', '12b00000-0000-0000-0000-00000000000b', '12b00000-0000-0000-0000-0000000000ec', 'B1', 'Sucursal B1', true, true, 1),
  ('12b00000-0000-0000-0000-0000000000c1', '12b00000-0000-0000-0000-00000000000c', '12b00000-0000-0000-0000-0000000000ed', 'C1', 'Sucursal C1', true, true, 1);
INSERT INTO org.unidad_operativa (id, tenant_id, empresa_id, sucursal_id, tipo, codigo, nombre, activo, version) VALUES
  ('12b00000-0000-0000-0000-000000000a11', '12b00000-0000-0000-0000-00000000000a', '12b00000-0000-0000-0000-0000000000ea', '12b00000-0000-0000-0000-0000000000a1', 'CAJA', 'CAJA-01', 'Caja de A1', true, 1);

INSERT INTO seg.producto (codigo, nombre) VALUES ('REST', 'SazónPOS') ON CONFLICT (codigo) DO NOTHING;
INSERT INTO seg.rol (id, tenant_id, producto_codigo, codigo, nombre, activo, obsoleto) VALUES
  ('12b00000-0000-0000-0000-000000000d01', NULL, 'REST', 'REST_USUARIOS', 'Rol predefinido', true, false),
  ('12b00000-0000-0000-0000-000000000d02', '12b00000-0000-0000-0000-00000000000a', 'REST', 'REST_USUARIOS_PROPIO', 'Rol propio', true, false);

-- Un usuario por caso: su id termina en 90NN, su membresía en fNN y su asignación en 10NN.
CREATE TEMP TABLE caso (
  numero text, nombre text, tenant text, membresia_estado text, rol text, alcance text, empresa text, sucursal text,
  unidad text, revocada boolean, esperado text[]
) ON COMMIT DROP;
INSERT INTO caso VALUES
  ('01', 'alcance tenant',       'a', 'ACTIVO',     'd01', 'TENANT',   NULL, NULL, NULL,  false, ARRAY['a1', 'a2', 'a3']),
  ('02', 'alcance empresa',      'a', 'ACTIVO',     'd01', 'EMPRESA',  'ea', NULL, NULL,  false, ARRAY['a1', 'a2']),
  ('03', 'alcance sucursal',     'a', 'ACTIVO',     'd01', 'SUCURSAL', NULL, 'a1', NULL,  false, ARRAY['a1']),
  ('04', 'alcance unidad',       'a', 'ACTIVO',     'd01', 'UNIDAD',   NULL, NULL, 'a11', false, ARRAY['a1']),
  ('05', 'solo otra sucursal',   'a', 'ACTIVO',     'd01', 'SUCURSAL', NULL, 'a2', NULL,  false, ARRAY['a2']),
  ('06', 'asignación revocada',  'a', 'ACTIVO',     'd01', 'TENANT',   NULL, NULL, NULL,  true,  ARRAY[]::text[]),
  ('07', 'membresía suspendida', 'a', 'SUSPENDIDO', 'd01', 'TENANT',   NULL, NULL, NULL,  false, ARRAY[]::text[]),
  ('08', 'solo un rol propio',   'a', 'ACTIVO',     'd02', 'TENANT',   NULL, NULL, NULL,  false, ARRAY[]::text[]),
  ('09', 'otro tenant',          'b', 'ACTIVO',     'd01', 'TENANT',   NULL, NULL, NULL,  false, ARRAY['b1']),
  ('10', 'tenant sin REST',      'c', 'ACTIVO',     'd01', 'TENANT',   NULL, NULL, NULL,  false, ARRAY[]::text[]);

CREATE FUNCTION pg_temp.id(p_sufijo text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('12b00000-0000-0000-0000-' || lpad(p_sufijo, 12, '0'))::uuid $$;

INSERT INTO seg.usuario (id, email, nombre, tipo, estado)
SELECT pg_temp.id('90' || numero), 'caso' || numero || '.contratousuarios@gmail.com', nombre, 'EXTERNO', 'ACTIVO' FROM caso;
INSERT INTO seg.membresia (id, usuario_id, tenant_id, estado)
SELECT pg_temp.id('f' || numero), pg_temp.id('90' || numero), pg_temp.id(tenant), membresia_estado FROM caso;
INSERT INTO seg.asignacion (id, tenant_id, membresia_id, rol_id, alcance, empresa_id, sucursal_id, unidad_id,
                            vigente_desde, revocada_en, motivo_revocacion)
SELECT pg_temp.id('10' || numero), pg_temp.id(tenant), pg_temp.id('f' || numero), pg_temp.id(rol), alcance,
       pg_temp.id(empresa), pg_temp.id(sucursal), pg_temp.id(unidad), current_date,
       CASE WHEN revocada THEN now() END, CASE WHEN revocada THEN 'Prueba' END
  FROM caso;
GRANT SELECT ON caso TO sazonpos_app;

SET LOCAL ROLE sazonpos_app;

-- ---------------------------------------------------------------------
-- 1. Cada sucursal con su tenant: exactamente los usuarios que la esperan, sin repetidos.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  fila     record;
  esperado text[];
  llegado  text[];
BEGIN
  FOR fila IN SELECT * FROM (VALUES ('a', 'a1'), ('a', 'a2'), ('a', 'a3'), ('b', 'b1'), ('c', 'c1')) AS s (tenant, sucursal) LOOP
    PERFORM set_config('app.tenant_id', pg_temp.id(fila.tenant)::text, true);
    esperado := ARRAY(SELECT numero FROM caso WHERE fila.sucursal = ANY (caso.esperado) ORDER BY numero);
    llegado := ARRAY(SELECT right(u.usuario_id::text, 2)
                       FROM contrato_rest.usuarios_sucursal(pg_temp.id(fila.sucursal)) u ORDER BY 1);
    IF llegado IS DISTINCT FROM esperado THEN
      RAISE EXCEPTION 'usuarios_sucursal, %: esperaba %, llegó %', fila.sucursal, esperado, llegado;
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 2. Sin tenant, con una sucursal ajena y sin sucursal: cero filas (RNF-010).
-- ---------------------------------------------------------------------
DO $$
DECLARE
  fila record;
BEGIN
  FOR fila IN
    SELECT * FROM (VALUES
      ('sin tenant', '', pg_temp.id('a1')),
      ('sucursal de otro tenant', pg_temp.id('a')::text, pg_temp.id('b1')),
      ('sucursal NULL', pg_temp.id('a')::text, NULL)
    ) AS casos (nombre, tenant, sucursal)
  LOOP
    PERFORM set_config('app.tenant_id', fila.tenant, true);
    IF EXISTS (SELECT 1 FROM contrato_rest.usuarios_sucursal(fila.sucursal)) THEN
      RAISE EXCEPTION 'usuarios_sucursal, %: devolvió filas', fila.nombre;
    END IF;
  END LOOP;
END $$;

RESET ROLE;

ROLLBACK;
