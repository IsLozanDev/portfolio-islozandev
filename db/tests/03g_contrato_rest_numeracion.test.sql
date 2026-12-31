-- Prueba de 03g_contrato_rest_numeracion (spec SP-13). La ejecuta tools/migrar/test/db-esquemas.test.mjs sobre una base
-- temporal con db/ aplicado. Siembra como superusuario. Todo en una transacción que se revierte. La concurrencia se
-- prueba aparte, en contrato-rest-numeracion.test.mjs.
BEGIN;

-- ---------------------------------------------------------------------
-- Siembra: A tiene la empresa EA (A1 y «HUMO-SP12») y la EB (A3, en régimen reducido). B es otro tenant con REST. C no
-- tiene REST.
-- ---------------------------------------------------------------------
CREATE FUNCTION pg_temp.id(p_sufijo text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('13000000-0000-0000-0000-' || lpad(p_sufijo, 12, '0'))::uuid $$;

INSERT INTO org.tenant (id, codigo, nombre, estado, version) VALUES
  (pg_temp.id('a'), 'contrato-numeracion-a', 'Contrato numeración A', 'ACTIVO', 1),
  (pg_temp.id('b'), 'contrato-numeracion-b', 'Contrato numeración B', 'ACTIVO', 1),
  (pg_temp.id('c'), 'contrato-numeracion-c', 'Contrato numeración C', 'ACTIVO', 1);
INSERT INTO org.suscripcion (id, tenant_id, producto_codigo, plan, estado, version) VALUES
  (pg_temp.id('c0a'), pg_temp.id('a'), 'REST', 'PRO', 'ACTIVA', 1),
  (pg_temp.id('c0b'), pg_temp.id('b'), 'REST', 'PRO', 'ACTIVA', 1);
INSERT INTO org.empresa (id, tenant_id, ruc, razon_social, version) VALUES
  (pg_temp.id('ea'), pg_temp.id('a'), '20100000132', 'Contrato numeración EA SAC', 1),
  (pg_temp.id('eb'), pg_temp.id('a'), '20100000133', 'Contrato numeración EB SAC', 1),
  (pg_temp.id('ec'), pg_temp.id('b'), '20100000134', 'Contrato numeración B SAC', 1),
  (pg_temp.id('ed'), pg_temp.id('c'), '20100000135', 'Contrato numeración C SAC', 1);
INSERT INTO org.sucursal (id, tenant_id, empresa_id, codigo, nombre, zona_horaria, es_principal, version) VALUES
  (pg_temp.id('a1'), pg_temp.id('a'), pg_temp.id('ea'), 'A1', 'Sucursal A1', 'America/Lima', true, 1),
  (pg_temp.id('a2'), pg_temp.id('a'), pg_temp.id('ea'), 'HUMO-SP12', 'Sucursal A2', 'America/Lima', false, 1),
  (pg_temp.id('a3'), pg_temp.id('a'), pg_temp.id('eb'), 'A3', 'Sucursal A3', 'America/Lima', true, 1),
  (pg_temp.id('b1'), pg_temp.id('b'), pg_temp.id('ec'), 'B1', 'Sucursal B1', 'America/Lima', true, 1),
  (pg_temp.id('c1'), pg_temp.id('c'), pg_temp.id('ed'), 'C1', 'Sucursal C1', 'America/Lima', true, 1);
INSERT INTO seg.usuario (id, email, nombre, tipo, estado) VALUES
  (pg_temp.id('901'), 'contrato.numeracion@gmail.com', 'Ana', 'INTERNO', 'ACTIVO');
INSERT INTO fe.emisor (id, tenant_id, empresa_id, proveedor, regimen_igv, creado_por) VALUES
  (pg_temp.id('fe'), pg_temp.id('a'), pg_temp.id('eb'), 'SIMULADO', 'REDUCIDO_RESTAURANTES', pg_temp.id('901'));

-- Código de error de una sentencia ejecutada como sazonpos_app, con el código estable del mensaje; o «ok».
CREATE FUNCTION pg_temp.resultado(p_sentencia text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sentencia;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE || ' ' || split_part(SQLERRM, ':', 1);
END $$;
CREATE FUNCTION pg_temp.espera(p_llegado text, p_esperado text, p_caso text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_llegado IS DISTINCT FROM p_esperado THEN
    RAISE EXCEPTION '%: esperaba %, llegó %', p_caso, p_esperado, p_llegado;
  END IF;
END $$;
-- Las series internas de una sucursal, leídas como superusuario.
CREATE FUNCTION pg_temp.series(p_sucursal text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(concat_ws(' ', s.tipo, s.serie, s.reinicio, s.digitos, s.ultimo_numero, s.version), ' | ' ORDER BY s.tipo)
    FROM seq.serie s WHERE s.sucursal_id = pg_temp.id(p_sucursal);
$$;

-- ---------------------------------------------------------------------
-- 1. crear_series_sucursal: dos series por sucursal, códigos por empresa, un evento por serie; repetirla no cambia nada.
-- ---------------------------------------------------------------------
SELECT set_config('app.tenant_id', pg_temp.id('a')::text, true);
SET LOCAL ROLE sazonpos_app;
SELECT contrato_rest.crear_series_sucursal(pg_temp.id('a1'), pg_temp.id('901'), 7, 3);
SELECT contrato_rest.crear_series_sucursal(pg_temp.id('a2'), pg_temp.id('901'));
SELECT contrato_rest.crear_series_sucursal(pg_temp.id('a3'), pg_temp.id('901'));
SELECT contrato_rest.crear_series_sucursal(pg_temp.id('a1'), pg_temp.id('901'), 99, 99);
RESET ROLE;

SELECT pg_temp.espera(pg_temp.series('a1'), 'ORDEN_COMPRA C001 NUNCA 4 3 1 | PEDIDO P001 DIARIO 4 7 1', 'series de A1');
SELECT pg_temp.espera(pg_temp.series('a2'), 'ORDEN_COMPRA C002 NUNCA 4 0 1 | PEDIDO P002 DIARIO 4 0 1', 'series de A2, código con guion');
SELECT pg_temp.espera(pg_temp.series('a3'), 'ORDEN_COMPRA C001 NUNCA 4 0 1 | PEDIDO P001 DIARIO 4 0 1', 'series de A3, otra empresa');

SELECT pg_temp.espera(
  (SELECT count(*)::text
     FROM sync.outbox o JOIN seq.serie s ON s.id = o.aggregate_id
    WHERE o.tenant_id = pg_temp.id('a') AND o.event_type = 'serie.creada' AND o.aggregate_type = 'serie'
      AND o.version = 1 AND o.schema_version = 2 AND o.sede_id = s.sucursal_id AND o.actor_id = pg_temp.id('901')
      AND o.payload = jsonb_build_object('serie_id', s.id, 'empresa_id', s.empresa_id, 'sucursal_id', s.sucursal_id,
                                         'unidad_id', NULL, 'tipo', s.tipo, 'serie', s.serie, 'digitos', s.digitos,
                                         'reinicio', s.reinicio, 'ultimo_numero', s.ultimo_numero, 'por', s.creado_por)),
  '6', 'eventos serie.creada');

-- ---------------------------------------------------------------------
-- 2. siguiente_numero_sucursal: continúa del último, con la fecha local; cada tipo con su contador.
-- ---------------------------------------------------------------------
SET LOCAL ROLE sazonpos_app;
DO $$
DECLARE
  hoy CONSTANT date := (clock_timestamp() AT TIME ZONE 'America/Lima')::date;
BEGIN
  PERFORM pg_temp.espera((SELECT n::text FROM contrato_rest.siguiente_numero_sucursal(pg_temp.id('a1'), 'PEDIDO') n),
                         format('(8,4,%s)', hoy), 'pedido 8 de A1');
  PERFORM pg_temp.espera((SELECT n::text FROM contrato_rest.siguiente_numero_sucursal(pg_temp.id('a1'), 'PEDIDO') n),
                         format('(9,4,%s)', hoy), 'pedido 9 de A1');
  PERFORM pg_temp.espera((SELECT n::text FROM contrato_rest.siguiente_numero_sucursal(pg_temp.id('a1'), 'ORDEN_COMPRA') n),
                         format('(4,4,%s)', hoy), 'compra 4 de A1');
  PERFORM pg_temp.espera((SELECT n::text FROM contrato_rest.siguiente_numero_sucursal(pg_temp.id('a2'), 'PEDIDO') n),
                         format('(1,4,%s)', hoy), 'primer pedido de A2');
  -- Una transacción revertida no consume el número: la subtransacción del bloque se deshace.
  BEGIN
    PERFORM contrato_rest.siguiente_numero_sucursal(pg_temp.id('a2'), 'PEDIDO');
    RAISE EXCEPTION 'deshacer' USING ERRCODE = 'ZZ999';
  EXCEPTION WHEN SQLSTATE 'ZZ999' THEN NULL;
  END;
  PERFORM pg_temp.espera((SELECT n.numero::text FROM contrato_rest.siguiente_numero_sucursal(pg_temp.id('a2'), 'PEDIDO') n), '2',
                         'pedido 2 de A2 tras revertir');
END $$;
RESET ROLE;

-- El periodo es el día de la sucursal, no el de UTC. En Kiritimati (UTC+14) y Pago Pago (UTC-11) nunca es el mismo día:
-- al menos una difiere de UTC a cualquier hora en que corra la prueba.
DO $$
DECLARE
  zona    text;
  periodo text;
  dia     text;
BEGIN
  FOREACH zona IN ARRAY ARRAY['Pacific/Kiritimati', 'Pacific/Pago_Pago'] LOOP
    UPDATE org.sucursal SET zona_horaria = zona WHERE id = pg_temp.id('a2');
    UPDATE seq.serie SET periodo = '2020-01-01', ultimo_numero = 50 WHERE sucursal_id = pg_temp.id('a2') AND tipo = 'PEDIDO';
    dia := to_char(clock_timestamp() AT TIME ZONE zona, 'YYYY-MM-DD');
    PERFORM pg_temp.espera((SELECT n::text FROM contrato_rest.siguiente_numero_sucursal(pg_temp.id('a2'), 'PEDIDO') n),
                           format('(1,4,%s)', dia), 'reinicio diario en ' || zona);
    SELECT s.periodo INTO periodo FROM seq.serie s WHERE s.sucursal_id = pg_temp.id('a2') AND s.tipo = 'PEDIDO';
    PERFORM pg_temp.espera(periodo, dia, 'periodo en ' || zona);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 3. Errores y aislamiento (RNF-010).
-- ---------------------------------------------------------------------
UPDATE seq.serie SET activa = false WHERE sucursal_id = pg_temp.id('a3') AND tipo = 'PEDIDO';

SET LOCAL ROLE sazonpos_app;
DO $$
DECLARE
  caso record;
BEGIN
  FOR caso IN
    SELECT * FROM (VALUES
      ('serie inactiva', 'a', format('SELECT * FROM contrato_rest.siguiente_numero_sucursal(%L, %L)', pg_temp.id('a3'), 'PEDIDO'), 'P0002 SERIE_NO_DISPONIBLE'),
      ('sin series', 'b', format('SELECT * FROM contrato_rest.siguiente_numero_sucursal(%L, %L)', pg_temp.id('b1'), 'PEDIDO'), 'P0002 SERIE_NO_DISPONIBLE'),
      ('comprobante', 'a', format('SELECT * FROM contrato_rest.siguiente_numero_sucursal(%L, %L)', pg_temp.id('a1'), 'BOLETA'), '22023 TIPO_NO_PERMITIDO'),
      ('tipo NULL', 'a', format('SELECT * FROM contrato_rest.siguiente_numero_sucursal(%L, NULL)', pg_temp.id('a1')), '22023 TIPO_NO_PERMITIDO'),
      ('numerar en otro tenant', 'a', format('SELECT * FROM contrato_rest.siguiente_numero_sucursal(%L, %L)', pg_temp.id('b1'), 'PEDIDO'), '22023 SUCURSAL_AJENA'),
      ('crear en otro tenant', 'a', format('SELECT contrato_rest.crear_series_sucursal(%L, %L)', pg_temp.id('b1'), pg_temp.id('901')), '22023 SUCURSAL_AJENA'),
      ('crear sin sucursal', 'a', format('SELECT contrato_rest.crear_series_sucursal(NULL, %L)', pg_temp.id('901')), '22023 SUCURSAL_AJENA'),
      ('crear sin REST', 'c', format('SELECT contrato_rest.crear_series_sucursal(%L, %L)', pg_temp.id('c1'), pg_temp.id('901')), '42501 TENANT_SIN_REST'),
      ('numerar sin tenant', '', format('SELECT * FROM contrato_rest.siguiente_numero_sucursal(%L, %L)', pg_temp.id('a1'), 'PEDIDO'), '42501 TENANT_SIN_REST'),
      ('leer fe.emisor', 'a', 'SELECT regimen_igv FROM fe.emisor', '42501 permission denied for schema fe'),
      ('leer seq.serie', 'a', 'SELECT serie FROM seq.serie', '42501 permission denied for schema seq')
    ) AS casos (nombre, tenant, sentencia, esperado)
  LOOP
    PERFORM set_config('app.tenant_id', CASE WHEN caso.tenant = '' THEN '' ELSE pg_temp.id(caso.tenant)::text END, true);
    PERFORM pg_temp.espera(pg_temp.resultado(caso.sentencia), caso.esperado, caso.nombre);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 4. tasa_igv: régimen del emisor o GENERAL; NULL sin tasa vigente, con una sucursal ajena o sin tenant.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  caso record;
BEGIN
  FOR caso IN
    SELECT * FROM (VALUES
      ('sin emisor', 'a', 'a1', '2026-12-31'::date, '0.18'),
      ('sin emisor y sin fecha', 'a', 'a1', NULL, '0.18'),
      ('régimen reducido', 'a', 'a3', '2026-12-31', '0.105'),
      ('régimen reducido, primer día de 2027', 'a', 'a3', '2027-01-01', '0.15'),
      ('régimen reducido, último día de 2027', 'a', 'a3', '2027-12-31', '0.15'),
      ('régimen reducido vencido', 'a', 'a3', '2028-01-01', NULL),
      ('sin emisor en 2027', 'a', 'a1', '2027-01-01', '0.18'),
      ('sucursal ajena', 'a', 'b1', '2026-12-31', NULL),
      ('tenant sin REST', 'c', 'c1', '2026-12-31', NULL),
      ('sin tenant', '', 'a1', '2026-12-31', NULL)
    ) AS casos (nombre, tenant, sucursal, fecha, esperado)
  LOOP
    PERFORM set_config('app.tenant_id', CASE WHEN caso.tenant = '' THEN '' ELSE pg_temp.id(caso.tenant)::text END, true);
    PERFORM pg_temp.espera(contrato_rest.tasa_igv(pg_temp.id(caso.sucursal), caso.fecha)::text, caso.esperado, 'tasa_igv, ' || caso.nombre);
  END LOOP;
END $$;
RESET ROLE;

ROLLBACK;
