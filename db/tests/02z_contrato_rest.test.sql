-- Prueba de 02z_contrato_rest (spec SP-04). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base temporal
-- con db/ aplicado. Siembra como superusuario. Todo en una transacción que se revierte.

-- Siembra con current_date: en la zona de Perú, como la api (fechaLocal) y las funciones (01i).
SET timezone = 'America/Lima';

BEGIN;

-- ---------------------------------------------------------------------
-- Siembra: A (REST activa), B (REST vencida) y C (solo GYM).
-- ---------------------------------------------------------------------
INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  ('04000000-0000-0000-0000-00000000000a', 'contrato-a', 'Contrato A', 'ACTIVO', 1),
  ('04000000-0000-0000-0000-00000000000b', 'contrato-b', 'Contrato B', 'ACTIVO', 1),
  ('04000000-0000-0000-0000-00000000000c', 'contrato-c', 'Contrato C', 'ACTIVO', 1);
INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version) VALUES
  ('04000000-0000-0000-0000-000000000c0a', '04000000-0000-0000-0000-00000000000a', 'REST', 'PRO', 'ACTIVA', 1),
  ('04000000-0000-0000-0000-000000000c0b', '04000000-0000-0000-0000-00000000000b', 'REST', 'PRO', 'VENCIDA', 1),
  ('04000000-0000-0000-0000-000000000c0c', '04000000-0000-0000-0000-00000000000c', 'GYM', 'PRO', 'ACTIVA', 1);

INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  ('04000000-0000-0000-0000-0000000000ea', '04000000-0000-0000-0000-00000000000a', '20100000041', 'Contrato A SAC', 1),
  ('04000000-0000-0000-0000-0000000000eb', '04000000-0000-0000-0000-00000000000b', '20100000042', 'Contrato B SAC', 1),
  ('04000000-0000-0000-0000-0000000000ec', '04000000-0000-0000-0000-00000000000c', '20100000043', 'Contrato C SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, codigo_establecimiento_sunat, es_principal, version) VALUES
  ('04000000-0000-0000-0000-0000000000a1', '04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', 'A1', 'Sucursal A1', '0000', true, 1),
  ('04000000-0000-0000-0000-0000000000a2', '04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', 'A2', 'Sucursal A2', '0001', false, 1),
  ('04000000-0000-0000-0000-0000000000b1', '04000000-0000-0000-0000-00000000000b', '04000000-0000-0000-0000-0000000000eb', 'B1', 'Sucursal B1', '0000', true, 1),
  ('04000000-0000-0000-0000-0000000000c1', '04000000-0000-0000-0000-00000000000c', '04000000-0000-0000-0000-0000000000ec', 'C1', 'Sucursal C1', '0000', true, 1);

-- Cada tenant tiene un usuario con un rol que da un permiso rest.* y uno plat.*. Ana (A) lo tiene solo en A1.
INSERT INTO seg.producto (codigo, nombre) VALUES ('PLAT', 'Plataforma'), ('REST', 'SazónPOS') ON CONFLICT (codigo) DO NOTHING;
INSERT INTO seg.permiso (codigo, producto_codigo, descripcion, alcance_minimo) VALUES
  ('rest.contratosp.ver', 'REST', 'Permiso REST de prueba', 'SUCURSAL'),
  ('plat.contratosp.ver', 'PLAT', 'Permiso PLAT de prueba', 'SUCURSAL');
INSERT INTO seg.rol (id, tenant_id, producto_codigo, codigo, nombre) VALUES
  ('04000000-0000-0000-0000-000000000d01', NULL, 'REST', 'REST_CONTRATOSP', 'Rol de prueba del contrato');
INSERT INTO seg.rol_permiso (rol_id, permiso_codigo) VALUES
  ('04000000-0000-0000-0000-000000000d01', 'rest.contratosp.ver'),
  ('04000000-0000-0000-0000-000000000d01', 'plat.contratosp.ver');
INSERT INTO seg.usuario (id, email, nombre, tipo, estado) VALUES
  ('04000000-0000-0000-0000-00000000090a', 'ana.contratosp@gmail.com', 'Ana', 'EXTERNO', 'ACTIVO'),
  ('04000000-0000-0000-0000-00000000090b', 'beto.contratosp@gmail.com', 'Beto', 'EXTERNO', 'ACTIVO'),
  ('04000000-0000-0000-0000-00000000090c', 'carla.contratosp@gmail.com', 'Carla', 'EXTERNO', 'ACTIVO');
INSERT INTO seg.membresia (id, usuario_id, tenant_id, estado) VALUES
  ('04000000-0000-0000-0000-000000000f0a', '04000000-0000-0000-0000-00000000090a', '04000000-0000-0000-0000-00000000000a', 'ACTIVO'),
  ('04000000-0000-0000-0000-000000000f0b', '04000000-0000-0000-0000-00000000090b', '04000000-0000-0000-0000-00000000000b', 'ACTIVO'),
  ('04000000-0000-0000-0000-000000000f0c', '04000000-0000-0000-0000-00000000090c', '04000000-0000-0000-0000-00000000000c', 'ACTIVO');
INSERT INTO seg.asignacion (id, tenant_id, membresia_id, rol_id, alcance, sucursal_id, vigente_desde) VALUES
  ('04000000-0000-0000-0000-00000000100a', '04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-000000000f0a', '04000000-0000-0000-0000-000000000d01', 'SUCURSAL', '04000000-0000-0000-0000-0000000000a1', current_date),
  ('04000000-0000-0000-0000-00000000100b', '04000000-0000-0000-0000-00000000000b', '04000000-0000-0000-0000-000000000f0b', '04000000-0000-0000-0000-000000000d01', 'TENANT', NULL, current_date),
  ('04000000-0000-0000-0000-00000000100c', '04000000-0000-0000-0000-00000000000c', '04000000-0000-0000-0000-000000000f0c', '04000000-0000-0000-0000-000000000d01', 'TENANT', NULL, current_date);

-- Un parámetro con valor en los tres niveles de A y uno en B; otro sin valores.
INSERT INTO cfg.parametro_def (codigo, producto_codigo, descripcion, tipo, valor_defecto, alcance_maximo) VALUES
  ('rest.contratosp.tasa', 'REST', 'Parámetro con valores', 'NUMERO', '1', 'SUCURSAL'),
  ('rest.contratosp.libre', 'REST', 'Parámetro sin valores', 'NUMERO', '9', 'SUCURSAL');
INSERT INTO cfg.parametro_valor (id, tenant_id, codigo, alcance, empresa_id, sucursal_id, valor, modificado_por) VALUES
  ('04000000-0000-0000-0000-000000002001', '04000000-0000-0000-0000-00000000000a', 'rest.contratosp.tasa', 'TENANT', NULL, NULL, '2', '04000000-0000-0000-0000-00000000090a'),
  ('04000000-0000-0000-0000-000000002002', '04000000-0000-0000-0000-00000000000a', 'rest.contratosp.tasa', 'EMPRESA', '04000000-0000-0000-0000-0000000000ea', NULL, '3', '04000000-0000-0000-0000-00000000090a'),
  ('04000000-0000-0000-0000-000000002003', '04000000-0000-0000-0000-00000000000a', 'rest.contratosp.tasa', 'SUCURSAL', NULL, '04000000-0000-0000-0000-0000000000a1', '4', '04000000-0000-0000-0000-00000000090a'),
  ('04000000-0000-0000-0000-000000002004', '04000000-0000-0000-0000-00000000000b', 'rest.contratosp.tasa', 'SUCURSAL', NULL, '04000000-0000-0000-0000-0000000000b1', '5', '04000000-0000-0000-0000-00000000090b');

-- Un medio de pago propio de A, vigente desde mañana, y uno de B.
INSERT INTO cat.catalogo_item (id, catalogo_id, tenant_id, codigo, nombre, orden, vigente_desde)
SELECT propio.id::uuid, c.id, propio.tenant_id::uuid, propio.codigo, propio.nombre, 90, propio.desde
  FROM cat.catalogo c
 CROSS JOIN (VALUES
   ('04000000-0000-0000-0000-000000003001', '04000000-0000-0000-0000-00000000000a', 'VALE_A', 'Vale de A', current_date + 1),
   ('04000000-0000-0000-0000-000000003002', '04000000-0000-0000-0000-00000000000b', 'VALE_B', 'Vale de B', current_date)
 ) AS propio (id, tenant_id, codigo, nombre, desde)
 WHERE c.codigo = 'MEDIO_PAGO';

-- Series: una TICKET por tenant, una inactiva y las cuatro de SUNAT en A.
INSERT INTO seq.serie (id, tenant_id, empresa_id, sucursal_id, tipo, serie, digitos, reinicio, ultimo_numero, activa, creado_por, modificado_por)
SELECT gen_random_uuid(), t.tenant::uuid, t.empresa::uuid, t.sucursal::uuid, t.tipo, t.serie, 8, 'NUNCA', 10, t.activa, t.usuario::uuid, t.usuario::uuid
  FROM (VALUES
    ('04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', '04000000-0000-0000-0000-0000000000a1', 'TICKET', 'TA', true, '04000000-0000-0000-0000-00000000090a'),
    ('04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', '04000000-0000-0000-0000-0000000000a1', 'TICKET', 'INACTIVA', false, '04000000-0000-0000-0000-00000000090a'),
    ('04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', '04000000-0000-0000-0000-0000000000a1', 'BOLETA', 'B001', true, '04000000-0000-0000-0000-00000000090a'),
    ('04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', '04000000-0000-0000-0000-0000000000a1', 'FACTURA', 'F001', true, '04000000-0000-0000-0000-00000000090a'),
    ('04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', '04000000-0000-0000-0000-0000000000a1', 'NOTA_CREDITO', 'BC01', true, '04000000-0000-0000-0000-00000000090a'),
    ('04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000ea', '04000000-0000-0000-0000-0000000000a1', 'NOTA_DEBITO', 'BD01', true, '04000000-0000-0000-0000-00000000090a'),
    ('04000000-0000-0000-0000-00000000000b', '04000000-0000-0000-0000-0000000000eb', '04000000-0000-0000-0000-0000000000b1', 'TICKET', 'TB', true, '04000000-0000-0000-0000-00000000090b'),
    ('04000000-0000-0000-0000-00000000000c', '04000000-0000-0000-0000-0000000000ec', '04000000-0000-0000-0000-0000000000c1', 'TICKET', 'TC', true, '04000000-0000-0000-0000-00000000090c')
  ) AS t (tenant, empresa, sucursal, tipo, serie, activa, usuario);

-- Corre la sentencia y exige que falle con ese SQLSTATE y, si se pide, con ese código al inicio del mensaje.
CREATE FUNCTION pg_temp.exigir_error(p_sentencia text, p_estado text, p_codigo text DEFAULT '') RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sentencia;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = p_estado AND starts_with(SQLERRM, p_codigo) THEN RETURN; END IF;
    RAISE EXCEPTION 'se esperaba % %, llegó % %: %', p_estado, p_codigo, SQLSTATE, SQLERRM, p_sentencia;
  END;
  RAISE EXCEPTION 'debía fallar con % %: %', p_estado, p_codigo, p_sentencia;
END;
$$;

-- ---------------------------------------------------------------------
-- 1. Tenant del contexto: con la RLS del dueño, como corren las funciones públicas.
-- ---------------------------------------------------------------------
SET LOCAL ROLE contrato_rest_dueno;

DO $$
DECLARE
  caso record;
BEGIN
  FOR caso IN
    SELECT * FROM (VALUES
      ('sin tenant', '', NULL::uuid),
      ('REST activa', '04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-00000000000a'::uuid),
      ('REST vencida', '04000000-0000-0000-0000-00000000000b', '04000000-0000-0000-0000-00000000000b'::uuid),
      ('sin REST', '04000000-0000-0000-0000-00000000000c', NULL::uuid)
    ) AS casos (nombre, tenant, esperado)
  LOOP
    PERFORM set_config('app.tenant_id', caso.tenant, true);
    IF contrato_rest.tenant_actual() IS DISTINCT FROM caso.esperado THEN
      RAISE EXCEPTION 'tenant_actual, %: llegó %', caso.nombre, contrato_rest.tenant_actual();
    END IF;
  END LOOP;
END $$;

-- El último caso deja fijado el tenant sin REST.
DO $$ BEGIN
  PERFORM contrato_rest.exigir_tenant();
  RAISE EXCEPTION 'exigir_tenant debía fallar sin suscripción REST';
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM NOT LIKE 'TENANT_SIN_REST:%' THEN RAISE; END IF;
END $$;

RESET ROLE;

-- ---------------------------------------------------------------------
-- 2. Lecturas, como sazonpos_app.
-- ---------------------------------------------------------------------
-- Lo que responde la plataforma, para comparar.
SELECT set_config('app.tenant_id', '04000000-0000-0000-0000-00000000000a', true);
SELECT set_config('prueba.permisos', (
  SELECT string_agg(permiso_codigo, ',' ORDER BY permiso_codigo)
    FROM seg.permisos_efectivos('04000000-0000-0000-0000-00000000090a', '04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-0000000000a1')), true);

SET LOCAL ROLE sazonpos_app;

DO $$
DECLARE
  ana         CONSTANT uuid := '04000000-0000-0000-0000-00000000090a';
  a1          CONSTANT uuid := '04000000-0000-0000-0000-0000000000a1';
  a2          CONSTANT uuid := '04000000-0000-0000-0000-0000000000a2';
  permisos    text;
  medios_pago text[];
BEGIN
  IF ARRAY(SELECT codigo::text FROM contrato_rest.sucursales_accesibles(ana)) IS DISTINCT FROM ARRAY['A1'] THEN
    RAISE EXCEPTION 'Ana solo debía acceder a A1';
  END IF;
  SELECT string_agg(permiso_codigo, ',' ORDER BY permiso_codigo) INTO permisos FROM contrato_rest.permisos_efectivos(ana, a1);
  IF permisos IS DISTINCT FROM 'plat.contratosp.ver,rest.contratosp.ver' OR permisos <> current_setting('prueba.permisos') THEN
    RAISE EXCEPTION 'permisos de Ana en A1: llegó %', permisos;
  END IF;
  IF EXISTS (SELECT 1 FROM contrato_rest.permisos_efectivos(ana, a2)) THEN
    RAISE EXCEPTION 'Ana no tiene permisos en A2';
  END IF;

  -- TR-RN-014: sucursal, empresa, tenant y defecto.
  IF (SELECT array_agg(p.origen || '=' || p.valor ORDER BY caso.orden)
        FROM (VALUES (1, 'rest.contratosp.tasa', a1), (2, 'rest.contratosp.tasa', a2), (3, 'rest.contratosp.tasa', NULL),
                     (4, 'rest.contratosp.libre', a1)) AS caso (orden, codigo, sucursal)
       CROSS JOIN LATERAL contrato_rest.parametro(caso.codigo, caso.sucursal) p)
     IS DISTINCT FROM ARRAY['SUCURSAL=4', 'EMPRESA=3', 'TENANT=2', 'DEFECTO=9'] THEN
    RAISE EXCEPTION 'parametro no respeta el orden de niveles';
  END IF;

  -- Solo estos códigos: otras pruebas SQL dejan ítems globales de más en la misma base.
  medios_pago := ARRAY(SELECT codigo || ':' || propio || ':' || estado FROM contrato_rest.catalogo_items('MEDIO_PAGO')
                        WHERE codigo IN ('EFECTIVO', 'VALE_A', 'VALE_B'));
  IF medios_pago IS DISTINCT FROM ARRAY['EFECTIVO:false:VISIBLE', 'VALE_A:true:FUERA_DE_VIGENCIA'] THEN
    RAISE EXCEPTION 'catalogo_items: llegó %', medios_pago;
  END IF;
  IF (SELECT estado FROM contrato_rest.catalogo_items('MEDIO_PAGO', current_date + 1) WHERE codigo = 'VALE_A') <> 'VISIBLE' THEN
    RAISE EXCEPTION 'catalogo_items debía usar la fecha pedida';
  END IF;
END $$;

-- RNF-010: con el tenant A, el usuario y la sucursal de B no devuelven nada de B.
DO $$
DECLARE
  beto CONSTANT uuid := '04000000-0000-0000-0000-00000000090b';
  b1   CONSTANT uuid := '04000000-0000-0000-0000-0000000000b1';
BEGIN
  IF EXISTS (SELECT 1 FROM contrato_rest.sucursales_accesibles(beto)) THEN RAISE EXCEPTION 'A ve sucursales de B'; END IF;
  IF EXISTS (SELECT 1 FROM contrato_rest.permisos_efectivos(beto, b1)) THEN RAISE EXCEPTION 'A ve permisos de B'; END IF;
  IF (SELECT valor FROM contrato_rest.parametro('rest.contratosp.tasa', b1)) <> '2' THEN
    RAISE EXCEPTION 'una sucursal ajena se resuelve como si no se hubiera pasado';
  END IF;
  IF EXISTS (SELECT 1 FROM contrato_rest.catalogo_items('MEDIO_PAGO') WHERE codigo = 'VALE_B') THEN
    RAISE EXCEPTION 'A ve ítems de B';
  END IF;
END $$;

-- Con REST vencida, B pierde los permisos rest.* y sigue leyendo lo demás.
SELECT set_config('app.tenant_id', '04000000-0000-0000-0000-00000000000b', true);
DO $$ BEGIN
  IF ARRAY(SELECT permiso_codigo::text FROM contrato_rest.permisos_efectivos('04000000-0000-0000-0000-00000000090b', '04000000-0000-0000-0000-0000000000b1'))
     IS DISTINCT FROM ARRAY['plat.contratosp.ver'] THEN
    RAISE EXCEPTION 'con REST vencida no debía haber permisos rest.*';
  END IF;
  IF (SELECT valor FROM contrato_rest.parametro('rest.contratosp.tasa', '04000000-0000-0000-0000-0000000000b1')) IS DISTINCT FROM '5'::jsonb THEN
    RAISE EXCEPTION 'con REST vencida parametro debía responder';
  END IF;
END $$;

-- Sin tenant, o con uno sin REST, las cinco lecturas salen vacías aunque sus datos existan.
DO $$
DECLARE
  carla  CONSTANT uuid := '04000000-0000-0000-0000-00000000090c';
  c1     CONSTANT uuid := '04000000-0000-0000-0000-0000000000c1';
  tenant text;
  filas  bigint;
BEGIN
  FOREACH tenant IN ARRAY ARRAY['', '04000000-0000-0000-0000-00000000000c'] LOOP
    PERFORM set_config('app.tenant_id', tenant, true);
    SELECT (SELECT count(*) FROM contrato_rest.sucursales_accesibles(carla))
         + (SELECT count(*) FROM contrato_rest.permisos_efectivos(carla, c1))
         + (SELECT count(*) FROM contrato_rest.versiones())
         + (SELECT count(*) FROM contrato_rest.parametro('rest.contratosp.tasa', c1))
         + (SELECT count(*) FROM contrato_rest.catalogo_items('MEDIO_PAGO')) INTO filas;
    IF filas <> 0 THEN RAISE EXCEPTION 'con el tenant «%» llegaron % filas', tenant, filas; END IF;
  END LOOP;
END $$;

-- TR-RNF-101: otorgar un rol y cambiar un parámetro suben cada uno su versión, y solo la suya.
SELECT set_config('app.tenant_id', '04000000-0000-0000-0000-00000000000a', true);
SELECT set_config('prueba.versiones', (SELECT to_jsonb(v)::text FROM contrato_rest.versiones() v), true);
RESET ROLE;
INSERT INTO seg.asignacion (id, tenant_id, membresia_id, rol_id, alcance, sucursal_id, vigente_desde) VALUES
  ('04000000-0000-0000-0000-00000000100d', '04000000-0000-0000-0000-00000000000a', '04000000-0000-0000-0000-000000000f0a', '04000000-0000-0000-0000-000000000d01', 'SUCURSAL', '04000000-0000-0000-0000-0000000000a2', current_date);
SET LOCAL ROLE sazonpos_app;
DO $$
DECLARE
  antes jsonb := current_setting('prueba.versiones')::jsonb;
  ahora record;
BEGIN
  SELECT * INTO STRICT ahora FROM contrato_rest.versiones();
  IF ahora.seguridad_tenant <= (antes->>'seguridad_tenant')::bigint OR ahora.parametros_tenant <> (antes->>'parametros_tenant')::bigint THEN
    RAISE EXCEPTION 'otorgar un rol debía subir solo seguridad_tenant: antes %, ahora %', antes, ahora;
  END IF;
END $$;
RESET ROLE;
UPDATE cfg.parametro_valor SET valor = '6' WHERE id = '04000000-0000-0000-0000-000000002001';
SET LOCAL ROLE sazonpos_app;
DO $$
DECLARE
  antes jsonb := current_setting('prueba.versiones')::jsonb;
BEGIN
  IF (SELECT parametros_tenant FROM contrato_rest.versiones()) <= (antes->>'parametros_tenant')::bigint THEN
    RAISE EXCEPTION 'cambiar un parámetro debía subir parametros_tenant';
  END IF;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------
-- 3. Correlativos (TR-RN-016).
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '04000000-0000-0000-0000-00000000000a', true);
SET LOCAL ROLE sazonpos_app;

DO $$
DECLARE
  empresa CONSTANT uuid := '04000000-0000-0000-0000-0000000000ea';
  emitido record;
BEGIN
  SELECT * INTO STRICT emitido FROM contrato_rest.siguiente_numero(empresa, 'TICKET', 'TA');
  IF (emitido.serie, emitido.numero, emitido.digitos) IS DISTINCT FROM ('TA'::varchar, 11::bigint, 8::smallint) THEN
    RAISE EXCEPTION 'primer número: llegó %', emitido;
  END IF;
  IF (SELECT numero FROM contrato_rest.siguiente_numero(empresa, 'TICKET', 'TA')) <> 12 THEN RAISE EXCEPTION 'debía seguir el 12'; END IF;

  -- Una operación que se revierte no consume el número.
  BEGIN
    PERFORM contrato_rest.siguiente_numero(empresa, 'TICKET', 'TA');
    RAISE EXCEPTION 'operación revertida' USING ERRCODE = 'P9999';
  EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;
  END;
  IF (SELECT numero FROM contrato_rest.siguiente_numero(empresa, 'TICKET', 'TA')) <> 13 THEN RAISE EXCEPTION 'el 13 se perdió al revertir'; END IF;
END $$;

SELECT pg_temp.exigir_error(format('SELECT * FROM contrato_rest.siguiente_numero(%L, %L, %L)', '04000000-0000-0000-0000-0000000000ea', tipo, serie),
                            '22023', 'SERIE_SUNAT_NO_PERMITIDA:')
  FROM (VALUES ('BOLETA', 'B001'), ('FACTURA', 'F001'), ('NOTA_CREDITO', 'BC01'), ('NOTA_DEBITO', 'BD01')) AS sunat (tipo, serie);
SELECT pg_temp.exigir_error(format('SELECT * FROM contrato_rest.siguiente_numero(%L, %L, %L)', empresa, 'TICKET', serie),
                            'P0002', 'SERIE_NO_DISPONIBLE:')
  FROM (VALUES ('04000000-0000-0000-0000-0000000000ea', 'NOEXISTE'), ('04000000-0000-0000-0000-0000000000ea', 'INACTIVA'),
               ('04000000-0000-0000-0000-0000000000eb', 'TB')) AS ausente (empresa, serie);

-- ---------------------------------------------------------------------
-- 4. Outbox: solo eventos rest.* y sucursales del tenant.
-- ---------------------------------------------------------------------
SELECT contrato_rest.publicar_evento('04000000-0000-0000-0000-00000000e001', '04000000-0000-0000-0000-0000000000a1', 'PEDIDO', '04000000-0000-0000-0000-00000000e101',
                                     'rest.pedido.registrado', 1, 1::smallint, '{"total": 25}', '04000000-0000-0000-0000-00000000090a', '10.0.0.1',
                                     repeat('a', 32));
SELECT contrato_rest.publicar_evento('04000000-0000-0000-0000-00000000e002', NULL, 'PEDIDO', '04000000-0000-0000-0000-00000000e101',
                                     'rest.pedido.anulado', 2, 1::smallint, '{}');

-- Mismo evento con un dato cambiado por caso.
CREATE FUNCTION pg_temp.publicacion(p_evento text, p_sucursal text, p_tipo text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT contrato_rest.publicar_evento(%L, %L, ''PEDIDO'', gen_random_uuid(), %L, 1, 1::smallint, ''{}'')',
                p_evento, p_sucursal, p_tipo);
$$;
SELECT pg_temp.exigir_error(pg_temp.publicacion('04000000-0000-0000-0000-00000000e003', NULL, tipo), '22023', 'EVENTO_NO_PERMITIDO:')
  FROM (VALUES ('tenant.suspendido'), ('plat.rol.creado'), ('rest.pedido'), ('rest.pedido.Registrado'),
               ('xrest.pedido.registrado'), (NULL)) AS ajeno (tipo);
SELECT pg_temp.exigir_error(pg_temp.publicacion('04000000-0000-0000-0000-00000000e003', '04000000-0000-0000-0000-0000000000b1', 'rest.pedido.registrado'),
                            '22023', 'SUCURSAL_AJENA:');
SELECT pg_temp.exigir_error(pg_temp.publicacion('04000000-0000-0000-0000-00000000e001', NULL, 'rest.pedido.registrado'), '23505');

-- Una operación que se revierte no deja su evento.
DO $$
BEGIN
  PERFORM contrato_rest.publicar_evento('04000000-0000-0000-0000-00000000e004', NULL, 'PEDIDO', gen_random_uuid(), 'rest.pedido.registrado', 1,
                                        1::smallint, '{}');
  RAISE EXCEPTION 'operación revertida' USING ERRCODE = 'P9999';
EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;
END $$;

-- ---------------------------------------------------------------------
-- 5. Auditoría: acciones rest.*, sucursal del tenant, enmascarado y tope de 64 KB.
-- ---------------------------------------------------------------------
SELECT contrato_rest.registrar_auditoria('04000000-0000-0000-0000-00000000a001', 'rest.pago.anular', 'PAGO', 'V-000981', '04000000-0000-0000-0000-00000000090a',
  '04000000-0000-0000-0000-0000000000a1', '{"cliente": {"dni": "45678912", "nombre": "Juana"}, "total": 25}',
  '{"pagos": [{"Token": "abc", "monto": 25}, {"password": {"x": 1}}, 7, null], "vacio": {}, "lista": []}',
  'Cobro duplicado', '10.0.0.1', repeat('b', 32));
SELECT contrato_rest.registrar_auditoria('04000000-0000-0000-0000-00000000a002', 'rest.pedido.anular', 'PEDIDO', 'P-1', NULL, NULL,
  NULL, jsonb_build_object('nota', repeat('x', 70000)));

CREATE FUNCTION pg_temp.auditoria(p_id text, p_accion text, p_sucursal text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT contrato_rest.registrar_auditoria(%L, %L, ''PAGO'', ''V-1'', NULL, %L, NULL, NULL)', p_id, p_accion, p_sucursal);
$$;
SELECT pg_temp.exigir_error(pg_temp.auditoria('04000000-0000-0000-0000-00000000a003', accion, NULL), '22023', 'ACCION_NO_PERMITIDA:')
  FROM (VALUES ('plat.rol.crear'), ('aud.dato_sensible.acceder'), ('rest.pago'), (NULL)) AS ajena (accion);
SELECT pg_temp.exigir_error(pg_temp.auditoria('04000000-0000-0000-0000-00000000a003', 'rest.pago.anular', '04000000-0000-0000-0000-0000000000b1'), '22023', 'SUCURSAL_AJENA:');
SELECT pg_temp.exigir_error(pg_temp.auditoria('04000000-0000-0000-0000-00000000a001', 'rest.pago.anular', NULL), '23505');

-- ---------------------------------------------------------------------
-- 6. Accesos denegados: la sucursal ajena se registra, no se rechaza.
-- ---------------------------------------------------------------------
SELECT contrato_rest.registrar_acceso_denegado('04000000-0000-0000-0000-00000000090a', 'rest.pago.anular', '04000000-0000-0000-0000-0000000000b1', 'POST',
                                               '/payments/:id/cancel', 'Sin acceso a la sucursal', 'SOMBRA', '10.0.0.1');
CREATE FUNCTION pg_temp.denegacion(p_modo text) RETURNS text
LANGUAGE sql AS $$
  SELECT format('SELECT contrato_rest.registrar_acceso_denegado(NULL, ''rest.pago.ver'', NULL, ''GET'', ''/payments'', ''x'', %L)', p_modo);
$$;
SELECT pg_temp.exigir_error(pg_temp.denegacion(modo), '22023', 'MODO_INVALIDO:') FROM (VALUES ('sombra'), (NULL)) AS invalido (modo);

-- ---------------------------------------------------------------------
-- 7. Escrituras según la suscripción: vencida funcionan, sin REST o sin tenant fallan.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', '04000000-0000-0000-0000-00000000000b', true);
DO $$ BEGIN
  IF (SELECT numero FROM contrato_rest.siguiente_numero('04000000-0000-0000-0000-0000000000eb', 'TICKET', 'TB')) <> 11 THEN
    RAISE EXCEPTION 'con REST vencida se debía seguir numerando';
  END IF;
END $$;
SELECT contrato_rest.registrar_auditoria('04000000-0000-0000-0000-00000000a004', 'rest.caja.cerrar', 'CAJA', 'C-1', NULL, NULL, NULL, NULL);
SELECT contrato_rest.registrar_acceso_denegado(NULL, 'rest.caja.ver', NULL, 'GET', '/pos', 'Falta el permiso', 'PERMISOS');
SELECT contrato_rest.publicar_evento('04000000-0000-0000-0000-00000000e005', '04000000-0000-0000-0000-0000000000b1', 'PEDIDO', '04000000-0000-0000-0000-00000000e102',
                                     'rest.pedido.registrado', 1, 1::smallint, '{}');

DO $$
DECLARE
  tenant    text;
  escritura text;
BEGIN
  FOREACH tenant IN ARRAY ARRAY['', '04000000-0000-0000-0000-00000000000c'] LOOP
    PERFORM set_config('app.tenant_id', tenant, true);
    FOREACH escritura IN ARRAY ARRAY[
      $q$SELECT * FROM contrato_rest.siguiente_numero('04000000-0000-0000-0000-0000000000ec', 'TICKET', 'TC')$q$,
      pg_temp.publicacion('04000000-0000-0000-0000-00000000e006', NULL, 'rest.pedido.registrado'),
      pg_temp.auditoria('04000000-0000-0000-0000-00000000a005', 'rest.pago.anular', NULL),
      pg_temp.denegacion('PERMISOS')
    ] LOOP
      PERFORM pg_temp.exigir_error(escritura, '42501', 'TENANT_SIN_REST:');
    END LOOP;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 8. Lo que quedó guardado, visto como superusuario.
-- ---------------------------------------------------------------------
RESET ROLE;
DO $$
DECLARE
  evento sync.outbox;
BEGIN
  IF EXISTS (SELECT 1 FROM seq.serie WHERE tipo <> 'TICKET' AND tenant_id = '04000000-0000-0000-0000-00000000000a' AND ultimo_numero <> 10) THEN
    RAISE EXCEPTION 'una serie SUNAT avanzó';
  END IF;
  IF ARRAY(SELECT right(event_id::text, 1) FROM sync.outbox WHERE event_id::text LIKE '04000000-0000-0000-0000-00000000e00_' ORDER BY 1)
     IS DISTINCT FROM ARRAY['1', '2', '5'] THEN
    RAISE EXCEPTION 'eventos guardados de más o de menos';
  END IF;
  SELECT * INTO STRICT evento FROM sync.outbox WHERE event_id = '04000000-0000-0000-0000-00000000e001';
  IF (evento.tenant_id, evento.sede_id, evento.origin, evento.actor_id, evento.ip, evento.trace_id, evento.payload, evento.occurred_at)
     IS DISTINCT FROM ('04000000-0000-0000-0000-00000000000a'::uuid, '04000000-0000-0000-0000-0000000000a1'::uuid, 'CLOUD'::text,
                       '04000000-0000-0000-0000-00000000090a'::uuid, '10.0.0.1'::inet, repeat('a', 32)::varchar, '{"total": 25}'::jsonb, now()) THEN
    RAISE EXCEPTION 'evento mal guardado: %', evento;
  END IF;
END $$;

DO $$
DECLARE
  registro aud.evento_auditoria;
  denegado seg.evento_seguridad;
  cadena   record;
BEGIN
  SELECT * INTO STRICT registro FROM aud.evento_auditoria WHERE id = '04000000-0000-0000-0000-00000000a001';
  IF (registro.tenant_id, registro.tipo, registro.origen, registro.usuario_id, registro.sucursal_id, registro.motivo, registro.ip)
     IS DISTINCT FROM ('04000000-0000-0000-0000-00000000000a'::uuid, 'OPERACION'::varchar, 'DIRECTO'::varchar, '04000000-0000-0000-0000-00000000090a'::uuid,
                       '04000000-0000-0000-0000-0000000000a1'::uuid, 'Cobro duplicado'::varchar, '10.0.0.1'::inet) THEN
    RAISE EXCEPTION 'auditoría mal guardada: %', registro;
  END IF;
  IF registro.antes IS DISTINCT FROM '{"cliente": {"dni": "***", "nombre": "Juana"}, "total": 25}' THEN
    RAISE EXCEPTION 'antes sin enmascarar: %', registro.antes;
  END IF;
  IF registro.despues IS DISTINCT FROM
     '{"pagos": [{"Token": "***", "monto": 25}, {"password": "***"}, 7, null], "vacio": {}, "lista": []}' THEN
    RAISE EXCEPTION 'despues sin enmascarar: %', registro.despues;
  END IF;

  SELECT * INTO STRICT registro FROM aud.evento_auditoria WHERE id = '04000000-0000-0000-0000-00000000a002';
  -- 70000 más el resto del JSON: llaves, clave, dos puntos, espacio y comillas.
  IF registro.antes IS NOT NULL OR registro.despues IS DISTINCT FROM '{"_truncado": true, "bytes": 70012}' THEN
    RAISE EXCEPTION 'despues sin recortar: %', left(registro.despues::text, 80);
  END IF;

  PERFORM set_config('app.tenant_id', '04000000-0000-0000-0000-00000000000a', true);
  SELECT * INTO cadena FROM aud.verificar_cadena(0, repeat('0', 64), 100);
  IF cadena.motivo IS NOT NULL OR cadena.filas <> 2 THEN RAISE EXCEPTION 'cadena de A rota: %', cadena; END IF;

  SELECT * INTO STRICT denegado FROM seg.evento_seguridad WHERE tenant_id = '04000000-0000-0000-0000-00000000000a';
  IF (denegado.tipo, denegado.usuario_id, denegado.ip, denegado.detalle) IS DISTINCT FROM
     ('ACCESO_DENEGADO'::varchar, '04000000-0000-0000-0000-00000000090a'::uuid, '10.0.0.1'::inet,
      '{"producto": "REST", "permiso": "rest.pago.anular", "sucursal_id": "04000000-0000-0000-0000-0000000000b1", "metodo": "POST",
        "ruta": "/payments/:id/cancel", "motivo": "Sin acceso a la sucursal", "modo": "SOMBRA"}'::jsonb) THEN
    RAISE EXCEPTION 'acceso denegado mal guardado: %', denegado;
  END IF;
  IF (SELECT count(*) FROM aud.evento_auditoria WHERE tenant_id = '04000000-0000-0000-0000-00000000000b') <> 1
     OR (SELECT count(*) FROM seg.evento_seguridad WHERE tenant_id = '04000000-0000-0000-0000-00000000000b') <> 1 THEN
    RAISE EXCEPTION 'con REST vencida se debía auditar y registrar el acceso denegado';
  END IF;
END $$;

ROLLBACK;
