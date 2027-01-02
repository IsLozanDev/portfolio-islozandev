-- Prueba de 03j_edge (spec 132). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal con db/
-- aplicado. Siembra como superusuario y evalúa con edge_test_app, sin BYPASSRLS y con los mismos privilegios que la
-- aplicación. Todo en una transacción que se revierte.

BEGIN;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edge_test_app') THEN
    CREATE ROLE edge_test_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'edge_test_sin_permiso') THEN
    CREATE ROLE edge_test_sin_permiso NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA edge TO edge_test_app, edge_test_sin_permiso;
GRANT SELECT, INSERT, UPDATE ON edge.agente, edge.codigo_activacion TO edge_test_app;
GRANT EXECUTE ON FUNCTION edge.codigo_por_hash(text), edge.agente_para_conexion(uuid) TO edge_test_app;

-- ---------------------------------------------------------------------
-- Tenant A (ACTIVO) con la sucursal A1 activa y la A2 inactiva. Tenant B (PRUEBA) con B1. Un agente y un código abierto
-- en cada sucursal; el agente de B está revocado.
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('13200000-0000-0000-0000-00000000000a', 'edge-a', 'Edge A', 'ACTIVO', 1),
  ('13200000-0000-0000-0000-00000000000b', 'edge-b', 'Edge B', 'PRUEBA', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('13200000-0000-0000-0000-0000000000ea', '13200000-0000-0000-0000-00000000000a', '20100070970', 'Edge A SAC', 1),
  ('13200000-0000-0000-0000-0000000000eb', '13200000-0000-0000-0000-00000000000b', '20100047218', 'Edge B SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, activo, version) VALUES
  ('13200000-0000-0000-0000-0000000005a1', '13200000-0000-0000-0000-00000000000a', '13200000-0000-0000-0000-0000000000ea', 'A1', 'Huancayo', true, 1),
  ('13200000-0000-0000-0000-0000000005a2', '13200000-0000-0000-0000-00000000000a', '13200000-0000-0000-0000-0000000000ea', 'A2', 'Cerrada', false, 1),
  ('13200000-0000-0000-0000-0000000005b1', '13200000-0000-0000-0000-00000000000b', '13200000-0000-0000-0000-0000000000eb', 'B1', 'Surco', true, 1);

INSERT INTO edge.agente (id, tenant_id, sucursal_id, nombre_equipo, sistema_operativo, version_agente, llave_publica, huella_llave,
                         enrolado_en, revocado_en, revocado_por) VALUES
  ('13200000-0000-0000-0000-00000000a6a1', '13200000-0000-0000-0000-00000000000a', '13200000-0000-0000-0000-0000000005a1', 'CAJA-PC', 'Windows 11', '0.1.0',
   '{"kty":"EC","crv":"P-256","x":"a","y":"a"}', repeat('a', 43), now(), NULL, NULL),
  ('13200000-0000-0000-0000-00000000a6a2', '13200000-0000-0000-0000-00000000000a', '13200000-0000-0000-0000-0000000005a2', 'CAJA-PC', 'Windows 11', '0.1.0',
   '{"kty":"EC","crv":"P-256","x":"c","y":"c"}', repeat('c', 43), now(), NULL, NULL),
  ('13200000-0000-0000-0000-00000000a6b1', '13200000-0000-0000-0000-00000000000b', '13200000-0000-0000-0000-0000000005b1', 'CAJA-PC', 'Windows 11', '0.1.0',
   '{"kty":"EC","crv":"P-256","x":"b","y":"b"}', repeat('b', 43), now(), now(), gen_random_uuid());

INSERT INTO edge.codigo_activacion (id, tenant_id, sucursal_id, codigo_hash, generado_por, generado_en, vence_en) VALUES
  ('13200000-0000-0000-0000-00000000c0a1', '13200000-0000-0000-0000-00000000000a', '13200000-0000-0000-0000-0000000005a1', repeat('a', 64), gen_random_uuid(), now(), now() + interval '30 minutes'),
  ('13200000-0000-0000-0000-00000000c0a2', '13200000-0000-0000-0000-00000000000a', '13200000-0000-0000-0000-0000000005a2', repeat('c', 64), gen_random_uuid(), now(), now() + interval '30 minutes'),
  ('13200000-0000-0000-0000-00000000c0b1', '13200000-0000-0000-0000-00000000000b', '13200000-0000-0000-0000-0000000005b1', repeat('b', 64), gen_random_uuid(), now(), now() + interval '30 minutes');

-- ---------------------------------------------------------------------
-- Restricciones.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  BEGIN
    INSERT INTO edge.codigo_activacion (id, tenant_id, sucursal_id, codigo_hash, generado_por, generado_en, vence_en) VALUES
      (gen_random_uuid(), '13200000-0000-0000-0000-00000000000a', '13200000-0000-0000-0000-0000000005a1', repeat('d', 64), gen_random_uuid(), now(), now());
    RAISE EXCEPTION 'un segundo código abierto en la sucursal debía rechazarse';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    UPDATE edge.codigo_activacion SET usado_en = now() WHERE id = '13200000-0000-0000-0000-00000000c0a1';
    RAISE EXCEPTION 'un código usado sin agente debía rechazarse';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE edge.agente SET llave_publica = llave_publica || '{"d":"secreta"}' WHERE id = '13200000-0000-0000-0000-00000000a6a1';
    RAISE EXCEPTION 'una llave con la parte privada debía rechazarse';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE edge.agente SET revocado_en = now() WHERE id = '13200000-0000-0000-0000-00000000a6a1';
    RAISE EXCEPTION 'una revocación sin autor debía rechazarse';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE edge.agente SET sucursal_id = '13200000-0000-0000-0000-0000000005b1' WHERE id = '13200000-0000-0000-0000-00000000a6a1';
    RAISE EXCEPTION 'un agente en la sucursal de otro tenant debía rechazarse';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END $$;

SET ROLE edge_test_app;

-- ---------------------------------------------------------------------
-- RLS: cada tenant ve y cambia solo lo suyo; sin tenant, nada. Nadie borra.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '13200000-0000-0000-0000-00000000000a', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM edge.agente) <> 2 OR (SELECT count(*) FROM edge.codigo_activacion) <> 2
     OR EXISTS (SELECT 1 FROM edge.agente WHERE tenant_id <> '13200000-0000-0000-0000-00000000000a') THEN
    RAISE EXCEPTION 'el tenant A debía ver solo sus dos agentes y sus dos códigos';
  END IF;
  UPDATE edge.agente SET version_agente = '9.9.9' WHERE id = '13200000-0000-0000-0000-00000000a6b1';
  IF FOUND THEN RAISE EXCEPTION 'el tenant A no debía modificar el agente del tenant B'; END IF;
  UPDATE edge.codigo_activacion SET anulado_en = now() WHERE id = '13200000-0000-0000-0000-00000000c0b1';
  IF FOUND THEN RAISE EXCEPTION 'el tenant A no debía anular el código del tenant B'; END IF;
  BEGIN
    INSERT INTO edge.codigo_activacion (id, tenant_id, sucursal_id, codigo_hash, generado_por, generado_en, vence_en) VALUES
      (gen_random_uuid(), '13200000-0000-0000-0000-00000000000b', '13200000-0000-0000-0000-0000000005b1', repeat('e', 64), gen_random_uuid(), now(), now());
    RAISE EXCEPTION 'el tenant A no debía crear un código en el tenant B';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM edge.agente;
    RAISE EXCEPTION 'un agente no debía poder borrarse';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SELECT set_config('app.tenant_id', '', false);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM edge.agente) OR EXISTS (SELECT 1 FROM edge.codigo_activacion) THEN
    RAISE EXCEPTION 'sin app.tenant_id no debía verse ningún agente ni código';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Las dos funciones leen sin contexto de tenant y dicen si el tenant y la sucursal operan.
-- ---------------------------------------------------------------------
DO $$ BEGIN
  IF (SELECT (codigo_id, tenant_id, sucursal_id, opera) FROM edge.codigo_por_hash(repeat('a', 64)))
     IS DISTINCT FROM ('13200000-0000-0000-0000-00000000c0a1'::uuid, '13200000-0000-0000-0000-00000000000a'::uuid, '13200000-0000-0000-0000-0000000005a1'::uuid, true) THEN
    RAISE EXCEPTION 'codigo_por_hash debía devolver el código de A1, que opera';
  END IF;
  IF (SELECT opera FROM edge.codigo_por_hash(repeat('b', 64))) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'un tenant en PRUEBA opera';
  END IF;
  IF (SELECT opera FROM edge.codigo_por_hash(repeat('c', 64))) IS DISTINCT FROM false
     OR (SELECT opera FROM edge.agente_para_conexion('13200000-0000-0000-0000-00000000a6a2')) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'una sucursal inactiva no opera';
  END IF;
  IF EXISTS (SELECT 1 FROM edge.codigo_por_hash(repeat('f', 64))) OR EXISTS (SELECT 1 FROM edge.agente_para_conexion(gen_random_uuid())) THEN
    RAISE EXCEPTION 'un código o un agente desconocido no debía devolver filas';
  END IF;
  IF (SELECT revocado FROM edge.agente_para_conexion('13200000-0000-0000-0000-00000000a6b1')) IS DISTINCT FROM true
     OR (SELECT revocado FROM edge.agente_para_conexion('13200000-0000-0000-0000-00000000a6a1')) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'agente_para_conexion debía distinguir al revocado';
  END IF;
END $$;

RESET ROLE;
UPDATE org.tenant SET estado = 'SUSPENDIDO' WHERE id = '13200000-0000-0000-0000-00000000000a';
SET ROLE edge_test_app;
DO $$ BEGIN
  IF (SELECT opera FROM edge.agente_para_conexion('13200000-0000-0000-0000-00000000a6a1')) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'un tenant suspendido no opera';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- Sin EXECUTE explícito nadie llama a las funciones; anon y authenticated no leen el esquema (regla 8).
-- ---------------------------------------------------------------------
RESET ROLE;
SET ROLE edge_test_sin_permiso;
DO $$ BEGIN
  BEGIN
    PERFORM edge.codigo_por_hash(repeat('a', 64));
    RAISE EXCEPTION 'codigo_por_hash no debía ser pública';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM edge.agente_para_conexion('13200000-0000-0000-0000-00000000a6a1');
    RAISE EXCEPTION 'agente_para_conexion no debía ser pública';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

DO $$
DECLARE
  rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol);
    IF has_schema_privilege(rol, 'edge', 'USAGE')
       OR has_table_privilege(rol, 'edge.agente', 'SELECT') OR has_table_privilege(rol, 'edge.codigo_activacion', 'SELECT')
       OR has_function_privilege(rol, 'edge.codigo_por_hash(text)', 'EXECUTE')
       OR has_function_privilege(rol, 'edge.agente_para_conexion(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION '% no debía tener acceso al esquema edge', rol;
    END IF;
  END LOOP;
END $$;

ROLLBACK;
