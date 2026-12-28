-- 02z · Contrato de base de datos para SazónPOS (spec SP-04). PostgreSQL 16. Reversible: rollback/02z_contrato_rest.sql.
-- El backend del restaurante comparte la base (PL-08) y se conecta con sazonpos_app, que no tiene privilegios sobre
-- ninguna tabla: solo ejecuta las funciones públicas de contrato_rest. Guía: docs/ops/contrato-bd-producto.md.

CREATE SCHEMA contrato_rest;

-- ---------------------------------------------------------------------
-- 1. Roles. contrato_rest_dueno es dueño de las funciones, sin login ni BYPASSRLS: la RLS por tenant le aplica.
--    sazonpos_app nace sin login; el LOGIN y la contraseña se activan a mano en cada ambiente (regla 9).
-- ---------------------------------------------------------------------
DO $$
BEGIN
  -- Los roles son de todo el cluster: dos bases que migran a la vez (pruebas en paralelo) chocan al crearlos.
  BEGIN
    CREATE ROLE contrato_rest_dueno NOLOGIN;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
  END;
  BEGIN
    CREATE ROLE sazonpos_app NOLOGIN;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
  END;
  -- PostgreSQL 16: ALTER ... OWNER TO exige poder hacer SET ROLE al dueño nuevo.
  EXECUTE format('GRANT contrato_rest_dueno TO %I', current_user);
END
$$;

-- ---------------------------------------------------------------------
-- 2. Privilegios del dueño: lo mínimo que tocan las funciones de plataforma que llama, que son SECURITY INVOKER.
-- ---------------------------------------------------------------------
-- CREATE: lo exige ALTER FUNCTION ... OWNER TO sobre funciones del esquema.
GRANT USAGE, CREATE ON SCHEMA contrato_rest TO contrato_rest_dueno;
GRANT USAGE ON SCHEMA contrato_rest TO sazonpos_app;
GRANT USAGE ON SCHEMA org, seg, cfg, cat, seq, sync, aud TO contrato_rest_dueno;

GRANT SELECT ON org.suscripcion, org.sucursal, org.unidad_operativa TO contrato_rest_dueno;

GRANT SELECT ON seg.asignacion, seg.membresia, seg.rol, seg.rol_permiso, seg.perfil, seg.perfil_rol, seg.permiso,
                seg.version_seguridad, seg.manifiesto_aplicado TO contrato_rest_dueno;
-- seg.usuario no tiene RLS y guarda correo y nombre: solo las columnas que leen las funciones.
GRANT SELECT (id, estado) ON seg.usuario TO contrato_rest_dueno;
GRANT INSERT ON seg.evento_seguridad TO contrato_rest_dueno;
GRANT USAGE ON SEQUENCE seg.evento_seguridad_id_seq TO contrato_rest_dueno;
GRANT EXECUTE ON FUNCTION seg.asignaciones_aplicables(uuid, uuid, uuid, uuid), seg.permisos_efectivos(uuid, uuid, uuid, uuid),
                          seg.sucursales_accesibles(uuid, uuid), seg.versiones_seguridad(uuid) TO contrato_rest_dueno;

GRANT SELECT ON cfg.parametro_def, cfg.parametro_valor, cfg.version_tenant, cfg.definiciones_aplicadas TO contrato_rest_dueno;
GRANT EXECUTE ON FUNCTION cfg.valor(varchar, uuid, uuid, uuid), cfg.versiones(uuid) TO contrato_rest_dueno;

GRANT SELECT ON cat.catalogo, cat.catalogo_item, cat.catalogo_item_tenant TO contrato_rest_dueno;
GRANT EXECUTE ON FUNCTION cat.items(varchar, uuid, date) TO contrato_rest_dueno;

GRANT SELECT, UPDATE (ultimo_numero, periodo) ON seq.serie TO contrato_rest_dueno;
GRANT EXECUTE ON FUNCTION seq.siguiente(uuid, uuid, varchar, varchar, timestamptz), seq.zona_de(uuid),
                          seq.periodo_de(varchar, varchar, timestamptz) TO contrato_rest_dueno;

GRANT INSERT ON sync.outbox TO contrato_rest_dueno;

-- tenant_id, numero y hash: los lee el trigger aud.encadenar, que corre con los privilegios de quien inserta.
GRANT INSERT, SELECT (tenant_id, numero, hash) ON aud.evento_auditoria TO contrato_rest_dueno;
GRANT EXECUTE ON FUNCTION aud.calcular_hash(aud.evento_auditoria, char), aud.contenido_canonico(aud.evento_auditoria)
  TO contrato_rest_dueno;

-- ---------------------------------------------------------------------
-- 3. Tenant del contexto. Internas: solo las llaman las funciones públicas, que corren como el dueño.
-- ---------------------------------------------------------------------
-- NULL si app.tenant_id no está fijado o el tenant nunca tuvo REST. Vale cualquier estado de la suscripción: al
-- vencer no se corta una operación abierta, y los permisos rest.* ya exigen que esté vigente.
CREATE FUNCTION contrato_rest.tenant_actual()
RETURNS uuid
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT su.tenant_id
    FROM org.suscripcion su
   WHERE su.tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
     AND su.producto_codigo = 'REST';
$$;

CREATE FUNCTION contrato_rest.exigir_tenant()
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  tenant uuid := contrato_rest.tenant_actual();
BEGIN
  IF tenant IS NULL THEN
    RAISE EXCEPTION 'TENANT_SIN_REST: app.tenant_id no está fijado o el tenant no tiene suscripción REST'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN tenant;
END;
$$;

-- Una sucursal NULL se admite: hay eventos y operaciones del tenant completo.
CREATE FUNCTION contrato_rest.exigir_sucursal(p_tenant uuid, p_sucursal uuid)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_sucursal IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM org.sucursal su WHERE su.tenant_id = p_tenant AND su.id = p_sucursal) THEN
    RAISE EXCEPTION 'SUCURSAL_AJENA: la sucursal % no es del tenant', p_sucursal USING ERRCODE = 'invalid_parameter_value';
  END IF;
END;
$$;

-- Formato común de eventos y acciones de auditoría del producto: rest.recurso.hecho.
CREATE FUNCTION contrato_rest.es_nombre_rest(p_nombre text)
RETURNS boolean
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT COALESCE(p_nombre ~ '^rest\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$', false);
$$;

-- Claves cuyo valor nunca se guarda en la auditoría (TR-RNF-026), en minúsculas. Misma lista que CAMPOS_ENMASCARADOS de
-- libs/plataforma/auditoria; una prueba de esa lib compara las dos.
CREATE FUNCTION contrato_rest.campos_enmascarados()
RETURNS text[]
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT ARRAY['clave', 'contrasena', 'password', 'token', 'secreto', 'secret', 'numero_documento', 'dni'];
$$;

-- Reemplaza por *** el valor de esas claves en cualquier nivel, también dentro de arreglos.
CREATE FUNCTION contrato_rest.enmascarar(p_valor jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE jsonb_typeof(p_valor)
           WHEN 'object' THEN (
             SELECT COALESCE(jsonb_object_agg(campo.clave,
                                              CASE WHEN lower(campo.clave) = ANY (contrato_rest.campos_enmascarados()) THEN '"***"'::jsonb
                                                   ELSE contrato_rest.enmascarar(campo.valor) END), '{}')
               FROM jsonb_each(p_valor) AS campo (clave, valor))
           WHEN 'array' THEN (
             SELECT COALESCE(jsonb_agg(contrato_rest.enmascarar(elemento.valor) ORDER BY elemento.posicion), '[]')
               FROM jsonb_array_elements(p_valor) WITH ORDINALITY AS elemento (valor, posicion))
           ELSE p_valor
         END;
$$;

-- Lo que se guarda de «antes» o «después»: enmascarado y, si pasa del tope, solo la marca con su tamaño.
CREATE FUNCTION contrato_rest.preparar_contenido(p_contenido jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  tamano_maximo_bytes CONSTANT integer := 64 * 1024;
  enmascarado jsonb := contrato_rest.enmascarar(p_contenido);
  bytes       integer := octet_length(enmascarado::text);
BEGIN
  IF bytes > tamano_maximo_bytes THEN
    RETURN jsonb_build_object('_truncado', true, 'bytes', bytes);
  END IF;
  RETURN enmascarado;
END;
$$;

-- ---------------------------------------------------------------------
-- 4. Lecturas. SECURITY DEFINER con dueño contrato_rest_dueno. Delegan en las funciones de plataforma, que devuelven
--    cero filas con un tenant NULL.
-- ---------------------------------------------------------------------
CREATE FUNCTION contrato_rest.sucursales_accesibles(p_usuario uuid)
RETURNS TABLE (sucursal_id uuid, empresa_id uuid, codigo varchar, nombre varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.sucursal_id, s.empresa_id, s.codigo, s.nombre
    FROM seg.sucursales_accesibles(p_usuario, contrato_rest.tenant_actual()) s;
$$;

-- Incluye los plat.*: el restaurante los usa para mostrar u ocultar lo que lleva a la plataforma.
CREATE FUNCTION contrato_rest.permisos_efectivos(p_usuario uuid, p_sucursal uuid, p_unidad uuid DEFAULT NULL)
RETURNS TABLE (permiso_codigo varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.permiso_codigo
    FROM seg.permisos_efectivos(p_usuario, contrato_rest.tenant_actual(), p_sucursal, p_unidad) p;
$$;

-- Claves de caché (TR-RNF-101): si una sube, lo guardado de permisos o de parámetros ya no vale.
CREATE FUNCTION contrato_rest.versiones()
RETURNS TABLE (seguridad_tenant bigint, seguridad_catalogo bigint, parametros_tenant bigint, parametros_definiciones bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT seguridad.vt, seguridad.vc, parametros.vt, parametros.vd
    FROM contrato_rest.tenant_actual() AS tenant
   CROSS JOIN LATERAL seg.versiones_seguridad(tenant) seguridad
   CROSS JOIN LATERAL cfg.versiones(tenant) parametros;
$$;

-- La empresa no se pide: cfg.valor la deriva de la sucursal.
CREATE FUNCTION contrato_rest.parametro(p_codigo varchar, p_sucursal uuid DEFAULT NULL)
RETURNS TABLE (valor jsonb, origen varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT v.valor, v.origen
    FROM cfg.valor(p_codigo, contrato_rest.tenant_actual(), NULL, p_sucursal) v;
$$;

CREATE FUNCTION contrato_rest.catalogo_items(p_codigo varchar, p_fecha date DEFAULT NULL)
RETURNS TABLE (item_id uuid, codigo varchar, codigo_externo varchar, nombre varchar,
               atributos jsonb, orden integer, propio boolean, estado varchar)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT i.item_id, i.codigo, i.codigo_externo, i.nombre, i.atributos, i.orden, i.propio, i.estado
    FROM cat.items(p_codigo, contrato_rest.tenant_actual(),
                   COALESCE(p_fecha, (now() AT TIME ZONE 'America/Lima')::date)) i
   ORDER BY i.orden, i.nombre, i.codigo;
$$;

-- ---------------------------------------------------------------------
-- 5. Escrituras. SECURITY DEFINER con dueño contrato_rest_dueno. Van en la transacción del producto: se confirman o
--    se revierten con ella. El mensaje de error empieza por un código estable.
-- ---------------------------------------------------------------------
-- Numera con now(): una fecha pasada en una serie DIARIO reiniciaría el correlativo. Los comprobantes SUNAT los
-- numera TR-FE al emitir; aquí dejarían huecos.
CREATE FUNCTION contrato_rest.siguiente_numero(p_empresa uuid, p_tipo varchar, p_serie varchar)
RETURNS TABLE (serie varchar, numero bigint, digitos smallint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tenant      uuid := contrato_rest.exigir_tenant();
  tipos_sunat CONSTANT varchar[] := ARRAY['BOLETA', 'FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO'];
BEGIN
  IF p_tipo = ANY (tipos_sunat) THEN
    RAISE EXCEPTION 'SERIE_SUNAT_NO_PERMITIDA: % se numera al emitir el comprobante por la API', p_tipo
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN QUERY SELECT s.serie, s.numero, s.digitos FROM seq.siguiente(tenant, p_empresa, p_tipo, p_serie) s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERIE_NO_DISPONIBLE: la serie % % no existe o está inactiva', p_tipo, p_serie
      USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

-- Solo eventos rest.*: el producto no publica a nombre de la plataforma. El esquema del evento no se comprueba.
CREATE FUNCTION contrato_rest.publicar_evento(p_event_id uuid, p_sucursal uuid, p_aggregate_type text, p_aggregate_id uuid,
                                              p_event_type text, p_version bigint, p_schema_version smallint, p_payload jsonb,
                                              p_actor uuid DEFAULT NULL, p_ip inet DEFAULT NULL, p_trace_id varchar DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tenant uuid := contrato_rest.exigir_tenant();
BEGIN
  IF NOT contrato_rest.es_nombre_rest(p_event_type) THEN
    RAISE EXCEPTION 'EVENTO_NO_PERMITIDO: «%» no tiene el formato rest.recurso.hecho', p_event_type
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM contrato_rest.exigir_sucursal(tenant, p_sucursal);
  INSERT INTO sync.outbox (event_id, tenant_id, sede_id, aggregate_type, aggregate_id, event_type, version, origin, payload,
                           schema_version, occurred_at, actor_id, ip, trace_id)
  VALUES (p_event_id, tenant, p_sucursal, p_aggregate_type, p_aggregate_id, p_event_type, p_version, 'CLOUD', p_payload,
          p_schema_version, now(), p_actor, p_ip, p_trace_id);
END;
$$;

-- El número y los hash los pone el trigger aud.encadenar, que bloquea la cadena del tenant hasta el commit: conviene
-- llamarla al final de la transacción.
CREATE FUNCTION contrato_rest.registrar_auditoria(p_id uuid, p_accion varchar, p_entidad_tipo varchar, p_entidad_id varchar,
                                                  p_usuario uuid, p_sucursal uuid, p_antes jsonb, p_despues jsonb,
                                                  p_motivo varchar DEFAULT NULL, p_ip inet DEFAULT NULL,
                                                  p_trace_id varchar DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tenant uuid := contrato_rest.exigir_tenant();
BEGIN
  IF NOT contrato_rest.es_nombre_rest(p_accion) THEN
    RAISE EXCEPTION 'ACCION_NO_PERMITIDA: «%» no tiene el formato rest.recurso.accion', p_accion
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM contrato_rest.exigir_sucursal(tenant, p_sucursal);
  INSERT INTO aud.evento_auditoria (id, tenant_id, tipo, origen, accion, entidad_tipo, entidad_id, usuario_id, sucursal_id,
                                    antes, despues, motivo, ip, trace_id, ocurrido_en)
  VALUES (p_id, tenant, 'OPERACION', 'DIRECTO', p_accion, p_entidad_tipo, p_entidad_id, p_usuario, p_sucursal,
          contrato_rest.preparar_contenido(p_antes), contrato_rest.preparar_contenido(p_despues), p_motivo, p_ip, p_trace_id,
          now());
END;
$$;

-- La sucursal no se valida: una ajena es justo lo que se registra. Las claves permiso, ruta, metodo y sucursal_id son
-- las que ya escribe el guard de la plataforma.
CREATE FUNCTION contrato_rest.registrar_acceso_denegado(p_usuario uuid, p_permiso varchar, p_sucursal uuid, p_metodo varchar,
                                                        p_ruta varchar, p_motivo varchar, p_modo varchar,
                                                        p_ip inet DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tenant uuid := contrato_rest.exigir_tenant();
BEGIN
  IF p_modo IS NULL OR p_modo NOT IN ('SOMBRA', 'PERMISOS') THEN
    RAISE EXCEPTION 'MODO_INVALIDO: «%» no es SOMBRA ni PERMISOS', p_modo USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO seg.evento_seguridad (tenant_id, usuario_id, tipo, detalle, ip)
  VALUES (tenant, p_usuario, 'ACCESO_DENEGADO',
          jsonb_build_object('producto', 'REST', 'permiso', p_permiso, 'sucursal_id', p_sucursal, 'metodo', p_metodo,
                             'ruta', p_ruta, 'motivo', p_motivo, 'modo', p_modo),
          p_ip);
END;
$$;

-- ---------------------------------------------------------------------
-- 6. Dueño de las funciones.
-- ---------------------------------------------------------------------
ALTER FUNCTION contrato_rest.tenant_actual() OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.exigir_tenant() OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.exigir_sucursal(uuid, uuid) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.es_nombre_rest(text) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.campos_enmascarados() OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.enmascarar(jsonb) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.preparar_contenido(jsonb) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.sucursales_accesibles(uuid) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.permisos_efectivos(uuid, uuid, uuid) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.versiones() OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.parametro(varchar, uuid) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.catalogo_items(varchar, date) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.siguiente_numero(uuid, varchar, varchar) OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.publicar_evento(uuid, uuid, text, uuid, text, bigint, smallint, jsonb, uuid, inet, varchar)
  OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.registrar_auditoria(uuid, varchar, varchar, varchar, uuid, uuid, jsonb, jsonb, varchar, inet, varchar)
  OWNER TO contrato_rest_dueno;
ALTER FUNCTION contrato_rest.registrar_acceso_denegado(uuid, varchar, uuid, varchar, varchar, varchar, varchar, inet)
  OWNER TO contrato_rest_dueno;

-- ---------------------------------------------------------------------
-- 7. Privilegios sobre las funciones. PostgreSQL concede EXECUTE a PUBLIC al crearlas: se retira a todas, incluidas las
--    internas, y sazonpos_app recibe solo las nueve públicas.
-- ---------------------------------------------------------------------
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA contrato_rest FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  contrato_rest.sucursales_accesibles(uuid),
  contrato_rest.permisos_efectivos(uuid, uuid, uuid),
  contrato_rest.versiones(),
  contrato_rest.parametro(varchar, uuid),
  contrato_rest.catalogo_items(varchar, date),
  contrato_rest.siguiente_numero(uuid, varchar, varchar),
  contrato_rest.publicar_evento(uuid, uuid, text, uuid, text, bigint, smallint, jsonb, uuid, inet, varchar),
  contrato_rest.registrar_auditoria(uuid, varchar, varchar, varchar, uuid, uuid, jsonb, jsonb, varchar, inet, varchar),
  contrato_rest.registrar_acceso_denegado(uuid, varchar, uuid, varchar, varchar, varchar, varchar, inet)
  TO sazonpos_app;

-- Solo hacía falta para ALTER FUNCTION ... OWNER TO.
REVOKE CREATE ON SCHEMA contrato_rest FROM contrato_rest_dueno;

-- Los esquemas de plataforma no se exponen por la Data API (regla 8). En PostgreSQL plano (CI) los roles de Supabase no
-- existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA contrato_rest FROM anon, authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA contrato_rest FROM anon, authenticated;
  END IF;
END
$$;
