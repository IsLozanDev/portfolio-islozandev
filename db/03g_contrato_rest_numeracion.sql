-- 03g · Contrato de SazónPOS: numeración por sucursal y tasa de IGV (spec SP-13). PostgreSQL 16.
-- Reversible: rollback/03g_contrato_rest_numeracion.sql. Guía: docs/ops/contrato-bd-producto.md.

-- PostgreSQL 16: ALTER ... OWNER TO exige poder hacer SET ROLE al dueño nuevo, y CREATE del dueño en el esquema.
DO $$
BEGIN
  EXECUTE format('GRANT contrato_rest_dueno TO %I', current_user);
END
$$;
GRANT CREATE ON SCHEMA contrato_rest TO contrato_rest_dueno;

GRANT INSERT ON seq.serie TO contrato_rest_dueno;
GRANT USAGE ON SCHEMA fe TO contrato_rest_dueno;
-- fe.emisor guarda también las credenciales del proveedor: solo las columnas que lee tasa_igv.
GRANT SELECT (tenant_id, empresa_id, regimen_igv) ON fe.emisor TO contrato_rest_dueno;

-- ---------------------------------------------------------------------
-- 1. Alta de las series internas. Internas: solo las llama crear_series_sucursal, que corre como el dueño.
-- ---------------------------------------------------------------------
-- Primer código libre de la empresa: P001, P002... El que llama tiene bloqueada la empresa.
CREATE FUNCTION contrato_rest.codigo_serie_libre(p_tenant uuid, p_empresa uuid, p_tipo varchar, p_prefijo varchar)
RETURNS varchar
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  cifras_minimas CONSTANT integer := 3;
  siguiente      text;
BEGIN
  SELECT (COALESCE(max(substr(s.serie, 2)::bigint), 0) + 1)::text INTO siguiente
    FROM seq.serie s
   WHERE s.tenant_id = p_tenant AND s.empresa_id = p_empresa AND s.tipo = p_tipo
     AND s.serie ~ ('^' || p_prefijo || '[0-9]+$');
  RETURN p_prefijo || lpad(siguiente, greatest(cifras_minimas, length(siguiente)), '0');
END;
$$;

-- Sin efecto si la sucursal ya tiene su serie de ese tipo, aunque esté inactiva. El evento lleva los mismos campos y
-- versión que el de TR-SEQ (libs/plataforma/correlativos).
CREATE FUNCTION contrato_rest.crear_serie_interna(p_tenant uuid, p_empresa uuid, p_sucursal uuid, p_usuario uuid,
                                                  p_tipo varchar, p_prefijo varchar, p_reinicio varchar, p_ultimo bigint)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  digitos_serie   CONSTANT smallint := 4;
  version_inicial CONSTANT bigint := 1;
  version_esquema CONSTANT smallint := 2;
  serie_id        uuid := gen_random_uuid();
  codigo          varchar;
BEGIN
  IF EXISTS (SELECT 1 FROM seq.serie s WHERE s.tenant_id = p_tenant AND s.sucursal_id = p_sucursal AND s.tipo = p_tipo) THEN
    RETURN;
  END IF;
  codigo := contrato_rest.codigo_serie_libre(p_tenant, p_empresa, p_tipo, p_prefijo);

  INSERT INTO seq.serie (id, tenant_id, empresa_id, sucursal_id, tipo, serie, digitos, reinicio, ultimo_numero, version,
                         creado_por, modificado_por)
  VALUES (serie_id, p_tenant, p_empresa, p_sucursal, p_tipo, codigo, digitos_serie, p_reinicio, p_ultimo, version_inicial,
          p_usuario, p_usuario);

  INSERT INTO sync.outbox (event_id, tenant_id, sede_id, aggregate_type, aggregate_id, event_type, version, origin, payload,
                           schema_version, occurred_at, actor_id)
  VALUES (gen_random_uuid(), p_tenant, p_sucursal, 'serie', serie_id, 'serie.creada', version_inicial, 'CLOUD',
          jsonb_build_object('serie_id', serie_id, 'empresa_id', p_empresa, 'sucursal_id', p_sucursal, 'unidad_id', NULL,
                             'tipo', p_tipo, 'serie', codigo, 'digitos', digitos_serie, 'reinicio', p_reinicio,
                             'ultimo_numero', p_ultimo, 'por', p_usuario),
          version_esquema, now(), p_usuario);
END;
$$;

-- ---------------------------------------------------------------------
-- 2. Funciones públicas.
-- ---------------------------------------------------------------------
-- p_ultimo_pedido y p_ultima_compra: el último número ya emitido, para una sucursal que venía numerando por su cuenta.
CREATE FUNCTION contrato_rest.crear_series_sucursal(p_sucursal uuid, p_usuario uuid, p_ultimo_pedido bigint DEFAULT 0,
                                                    p_ultima_compra bigint DEFAULT 0)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tenant  uuid := contrato_rest.exigir_tenant();
  empresa uuid;
BEGIN
  SELECT su.empresa_id INTO empresa FROM org.sucursal su WHERE su.tenant_id = tenant AND su.id = p_sucursal;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUCURSAL_AJENA: la sucursal % no es del tenant', p_sucursal USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Dos altas simultáneas en la empresa elegirían el mismo código.
  PERFORM pg_advisory_xact_lock(hashtextextended('contrato_rest.series:' || empresa, 0));

  PERFORM contrato_rest.crear_serie_interna(tenant, empresa, p_sucursal, p_usuario, 'PEDIDO', 'P', 'DIARIO', p_ultimo_pedido);
  PERFORM contrato_rest.crear_serie_interna(tenant, empresa, p_sucursal, p_usuario, 'ORDEN_COMPRA', 'C', 'NUNCA', p_ultima_compra);
END;
$$;

-- fecha es el día local de la sucursal con el que se numeró: el documento arma su número con ella.
CREATE FUNCTION contrato_rest.siguiente_numero_sucursal(p_sucursal uuid, p_tipo varchar)
RETURNS TABLE (numero bigint, digitos smallint, fecha date)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tenant         uuid := contrato_rest.exigir_tenant();
  tipos_internos CONSTANT varchar[] := ARRAY['PEDIDO', 'ORDEN_COMPRA'];
  empresa        uuid;
  codigo         varchar;
  instante       timestamptz;
BEGIN
  IF p_tipo IS NULL OR NOT p_tipo = ANY (tipos_internos) THEN
    RAISE EXCEPTION 'TIPO_NO_PERMITIDO: «%» no es PEDIDO ni ORDEN_COMPRA', p_tipo USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM contrato_rest.exigir_sucursal(tenant, p_sucursal);

  SELECT s.empresa_id, s.serie INTO empresa, codigo
    FROM seq.serie s
   WHERE s.tenant_id = tenant AND s.sucursal_id = p_sucursal AND s.tipo = p_tipo AND s.activa
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERIE_NO_DISPONIBLE: la sucursal % no tiene activa su serie de %', p_sucursal, p_tipo
      USING ERRCODE = 'no_data_found';
  END IF;

  -- La hora se lee con la fila ya bloqueada. now() es la del inicio de la transacción: a medianoche, una que empezó
  -- antes y numera después volvería al día anterior y reiniciaría la serie otra vez.
  instante := clock_timestamp();
  RETURN QUERY
    SELECT emitido.numero, emitido.digitos, (instante AT TIME ZONE seq.zona_de(p_sucursal))::date
      FROM seq.siguiente(tenant, empresa, p_tipo, codigo, instante) emitido;
END;
$$;

-- La misma tasa que TR-FE pone en el comprobante: el ítem del régimen o, si cambia cada año, `<régimen>_<año>`. NULL si no hay una vigente o la sucursal no es del tenant.
CREATE FUNCTION contrato_rest.tasa_igv(p_sucursal uuid, p_fecha date DEFAULT NULL)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (item.atributos ->> 'tasa')::numeric
    FROM org.sucursal su
    LEFT JOIN fe.emisor emisor ON emisor.tenant_id = su.tenant_id AND emisor.empresa_id = su.empresa_id
   CROSS JOIN LATERAL (SELECT COALESCE(p_fecha, (now() AT TIME ZONE 'America/Lima')::date) AS fecha,
                              COALESCE(emisor.regimen_igv, 'GENERAL') AS regimen) consulta
   CROSS JOIN LATERAL cat.items('TASA_IGV', su.tenant_id, consulta.fecha) item
   WHERE su.tenant_id = contrato_rest.tenant_actual()
     AND su.id = p_sucursal
     AND item.codigo IN (consulta.regimen, consulta.regimen || '_' || to_char(consulta.fecha, 'YYYY'))
     AND item.estado = 'VISIBLE'
   ORDER BY item.codigo
   LIMIT 1;
$$;

-- ---------------------------------------------------------------------
-- 3. Dueño y privilegios.
-- ---------------------------------------------------------------------
ALTER FUNCTION contrato_rest.codigo_serie_libre(uuid, uuid, varchar, varchar) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.crear_serie_interna(uuid, uuid, uuid, uuid, varchar, varchar, varchar, bigint) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.crear_series_sucursal(uuid, uuid, bigint, bigint) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.siguiente_numero_sucursal(uuid, varchar) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.tasa_igv(uuid, date) OWNER TO contrato_rest_dueno;

-- Solo hacía falta para ALTER FUNCTION ... OWNER TO.
REVOKE CREATE ON SCHEMA contrato_rest FROM contrato_rest_dueno;

REVOKE EXECUTE ON FUNCTION
  contrato_rest.codigo_serie_libre(uuid, uuid, varchar, varchar),
  contrato_rest.crear_serie_interna(uuid, uuid, uuid, uuid, varchar, varchar, varchar, bigint),
  contrato_rest.crear_series_sucursal(uuid, uuid, bigint, bigint),
  contrato_rest.siguiente_numero_sucursal(uuid, varchar),
  contrato_rest.tasa_igv(uuid, date)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  contrato_rest.crear_series_sucursal(uuid, uuid, bigint, bigint),
  contrato_rest.siguiente_numero_sucursal(uuid, varchar),
  contrato_rest.tasa_igv(uuid, date)
  TO sazonpos_app;

-- Los esquemas de plataforma no se exponen por la Data API (regla 8). En PostgreSQL plano (CI) los roles de Supabase no
-- existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION
      contrato_rest.codigo_serie_libre(uuid, uuid, varchar, varchar),
      contrato_rest.crear_serie_interna(uuid, uuid, uuid, uuid, varchar, varchar, varchar, bigint),
      contrato_rest.crear_series_sucursal(uuid, uuid, bigint, bigint),
      contrato_rest.siguiente_numero_sucursal(uuid, varchar),
      contrato_rest.tasa_igv(uuid, date)
      FROM anon, authenticated;
  END IF;
END
$$;
