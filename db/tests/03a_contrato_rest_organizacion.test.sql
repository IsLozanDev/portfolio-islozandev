-- Prueba de 03a_contrato_rest_organizacion (spec SP-06). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Siembra como superusuario. Todo en una transacción que se revierte.
BEGIN;

-- ---------------------------------------------------------------------
-- Siembra: A (REST activa), B (REST vencida) y C (solo GYM).
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('06000000-0000-0000-0000-00000000000a', 'contrato-org-a', 'Contrato org A', 'ACTIVO', 1),
  ('06000000-0000-0000-0000-00000000000b', 'contrato-org-b', 'Contrato org B', 'ACTIVO', 1),
  ('06000000-0000-0000-0000-00000000000c', 'contrato-org-c', 'Contrato org C', 'ACTIVO', 1);
INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version) VALUES
  ('06000000-0000-0000-0000-000000000c0a', '06000000-0000-0000-0000-00000000000a', 'REST', 'PRO', 'ACTIVA', 1),
  ('06000000-0000-0000-0000-000000000c0b', '06000000-0000-0000-0000-00000000000b', 'REST', 'PRO', 'VENCIDA', 1),
  ('06000000-0000-0000-0000-000000000c0c', '06000000-0000-0000-0000-00000000000c', 'GYM', 'PRO', 'ACTIVA', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('06000000-0000-0000-0000-0000000000ea', '06000000-0000-0000-0000-00000000000a', '20100000061', 'Contrato org A SAC', 1),
  ('06000000-0000-0000-0000-0000000000eb', '06000000-0000-0000-0000-00000000000b', '20100000062', 'Contrato org B SAC', 1),
  ('06000000-0000-0000-0000-0000000000ec', '06000000-0000-0000-0000-00000000000c', '20100000063', 'Contrato org C SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, zona_horaria, es_principal, activo, version) VALUES
  ('06000000-0000-0000-0000-0000000000a1', '06000000-0000-0000-0000-00000000000a', '06000000-0000-0000-0000-0000000000ea', 'A1', 'Sucursal A1', '0000', 'America/Lima', true, true, 1),
  ('06000000-0000-0000-0000-0000000000a2', '06000000-0000-0000-0000-00000000000a', '06000000-0000-0000-0000-0000000000ea', 'A2', 'Sucursal A2', NULL, 'America/Bogota', false, false, 1),
  ('06000000-0000-0000-0000-0000000000b1', '06000000-0000-0000-0000-00000000000b', '06000000-0000-0000-0000-0000000000eb', 'B1', 'Sucursal B1', '0000', 'America/Lima', true, true, 1),
  ('06000000-0000-0000-0000-0000000000c1', '06000000-0000-0000-0000-00000000000c', '06000000-0000-0000-0000-0000000000ec', 'C1', 'Sucursal C1', '0000', 'America/Lima', true, true, 1);
INSERT INTO org.unidad_operativa (id, tenant_id, empresa_id, sucursal_id, tipo, codigo, nombre, activo, version) VALUES
  ('06000000-0000-0000-0000-000000000a11', '06000000-0000-0000-0000-00000000000a', '06000000-0000-0000-0000-0000000000ea', '06000000-0000-0000-0000-0000000000a1', 'CAJA', 'CAJA-01', 'Caja 1', true, 1),
  ('06000000-0000-0000-0000-000000000a12', '06000000-0000-0000-0000-00000000000a', '06000000-0000-0000-0000-0000000000ea', '06000000-0000-0000-0000-0000000000a1', 'CAJA', 'CAJA-02', 'Caja 2', false, 1),
  ('06000000-0000-0000-0000-000000000a13', '06000000-0000-0000-0000-00000000000a', '06000000-0000-0000-0000-0000000000ea', '06000000-0000-0000-0000-0000000000a1', 'SALON', 'SALON-01', 'Salón 1', true, 1),
  ('06000000-0000-0000-0000-000000000a21', '06000000-0000-0000-0000-00000000000a', '06000000-0000-0000-0000-0000000000ea', '06000000-0000-0000-0000-0000000000a2', 'CAJA', 'CAJA-03', 'Caja 3', true, 1),
  ('06000000-0000-0000-0000-000000000b11', '06000000-0000-0000-0000-00000000000b', '06000000-0000-0000-0000-0000000000eb', '06000000-0000-0000-0000-0000000000b1', 'CAJA', 'CAJA-01', 'Caja de B', true, 1);

SET LOCAL ROLE sazonpos_app;

-- ---------------------------------------------------------------------
-- 1. contexto_sucursal, sin app.tenant_id fijado.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '', true);

DO $$
DECLARE
  caso    record;
  llegado text;
BEGIN
  FOR caso IN
    SELECT * FROM (VALUES
      ('REST activa', '06000000-0000-0000-0000-0000000000a1'::uuid,
       '(06000000-0000-0000-0000-00000000000a,06000000-0000-0000-0000-0000000000ea,A1,0000,America/Lima,t)'),
      ('inactiva y sin establecimiento', '06000000-0000-0000-0000-0000000000a2',
       '(06000000-0000-0000-0000-00000000000a,06000000-0000-0000-0000-0000000000ea,A2,,America/Bogota,f)'),
      ('REST vencida', '06000000-0000-0000-0000-0000000000b1',
       '(06000000-0000-0000-0000-00000000000b,06000000-0000-0000-0000-0000000000eb,B1,0000,America/Lima,t)'),
      ('tenant sin REST', '06000000-0000-0000-0000-0000000000c1', NULL),
      ('inexistente', '06000000-0000-0000-0000-0000000000ff', NULL),
      ('NULL', NULL, NULL)
    ) AS casos (nombre, sucursal, esperado)
  LOOP
    SELECT c::text INTO llegado FROM contrato_rest.contexto_sucursal(caso.sucursal) c;
    IF llegado IS DISTINCT FROM caso.esperado THEN
      RAISE EXCEPTION 'contexto_sucursal, %: llegó %', caso.nombre, llegado;
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 2. cajas_sucursal: solo CAJA, de esa sucursal y del tenant fijado (RNF-010).
-- ---------------------------------------------------------------------
DO $$
DECLARE
  tenant_a CONSTANT text := '06000000-0000-0000-0000-00000000000a';
  tenant_b CONSTANT text := '06000000-0000-0000-0000-00000000000b';
  a1       CONSTANT uuid := '06000000-0000-0000-0000-0000000000a1';
  a2       CONSTANT uuid := '06000000-0000-0000-0000-0000000000a2';
  caso     record;
  llegado  text[];
BEGIN
  FOR caso IN
    SELECT * FROM (VALUES
      ('sucursal activa', tenant_a, a1, ARRAY['CAJA-01:true', 'CAJA-02:false']),
      ('caja activa en una sucursal inactiva', tenant_a, a2, ARRAY['CAJA-03:false']),
      ('sin tenant', '', a1, ARRAY[]::text[]),
      ('otro tenant', tenant_b, a1, ARRAY[]::text[]),
      ('sucursal NULL', tenant_a, NULL, ARRAY[]::text[])
    ) AS casos (nombre, tenant, sucursal, esperado)
  LOOP
    PERFORM set_config('app.tenant_id', caso.tenant, true);
    llegado := ARRAY(SELECT c.codigo || ':' || c.activo FROM contrato_rest.cajas_sucursal(caso.sucursal) c);
    IF llegado IS DISTINCT FROM caso.esperado THEN
      RAISE EXCEPTION 'cajas_sucursal, %: llegó %', caso.nombre, llegado;
    END IF;
  END LOOP;
END $$;

RESET ROLE;

ROLLBACK;
