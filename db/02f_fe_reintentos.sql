-- 02f · Facturación electrónica TR-FE: calendario de reintentos de envío hasta el plazo (spec 56). PostgreSQL 16.
-- Reversible: rollback/02f_fe_reintentos.sql.
-- Una fila por comprobante que quedó en PENDIENTE_ENVIO sin respuesta final. La base es la fuente de verdad del
-- calendario: si Redis pierde los trabajos, el barrido por minuto los vuelve a encolar (TR-RNF-105). No se guardan
-- datos del adquirente.

-- ---------------------------------------------------------------------
-- 1. Calendario. RESUELTO es terminal: la fila no vuelve a PENDIENTE ni se borra.
-- ---------------------------------------------------------------------
CREATE TABLE fe.reintento_envio (
  comprobante_id      uuid PRIMARY KEY REFERENCES fe.comprobante (id),
  tenant_id           uuid        NOT NULL,
  estado              varchar(10) NOT NULL CHECK (estado IN ('PENDIENTE','RESUELTO')),
  intentos            smallint    NOT NULL CHECK (intentos >= 1),
  ultimo_resultado    varchar(26) NOT NULL CHECK (ultimo_resultado IN ('ERROR_TECNICO','CREDENCIAL_INVALIDA','NO_ENVIADO')),
  proximo_intento_en  timestamptz NOT NULL,
  vence_envio_en      timestamptz NOT NULL,
  vencido             boolean     NOT NULL DEFAULT false,
  alertado_en         timestamptz,
  version             integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  creado_en           timestamptz NOT NULL DEFAULT now(),
  modificado_en       timestamptz
);
CREATE INDEX ix_reintento_debido ON fe.reintento_envio (proximo_intento_en) WHERE estado = 'PENDIENTE';
CREATE INDEX ix_reintento_alerta ON fe.reintento_envio (vence_envio_en) WHERE estado = 'PENDIENTE' AND alertado_en IS NULL;

CREATE FUNCTION fe.proteger_reintento_envio() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.estado <> 'RESUELTO' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'El reintento de envío está RESUELTO y no cambia'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RAISE EXCEPTION 'El reintento de envío no se borra: % sobre fe.reintento_envio no está permitido', TG_OP
    USING ERRCODE = 'restrict_violation';
END
$$;

CREATE TRIGGER tg_proteger_reintento_envio BEFORE UPDATE OR DELETE ON fe.reintento_envio
  FOR EACH ROW EXECUTE FUNCTION fe.proteger_reintento_envio();

-- ---------------------------------------------------------------------
-- 2. RLS por app.tenant_id, como el resto de fe. Sin DELETE.
-- ---------------------------------------------------------------------
ALTER TABLE fe.reintento_envio ENABLE ROW LEVEL SECURITY;
ALTER TABLE fe.reintento_envio FORCE ROW LEVEL SECURITY;

CREATE POLICY reintento_envio_select ON fe.reintento_envio FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY reintento_envio_insert ON fe.reintento_envio FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY reintento_envio_update ON fe.reintento_envio FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 3. Barrido entre tenants: los debidos y los que llegan a 24 h del plazo sin alerta. Devuelven solo
--    (comprobante_id, tenant_id, intentos); el worker relee cada fila con el contexto del tenant y la RLS.
--    fe.reintentos_conteo solo cuenta, para las métricas.
--    Dueño org_lector, como ntf.programaciones_atrasadas (01t).
-- ---------------------------------------------------------------------
GRANT SELECT ON fe.reintento_envio TO org_lector;
CREATE POLICY reintento_envio_lector ON fe.reintento_envio FOR SELECT TO org_lector USING (true);

CREATE FUNCTION fe.reintentos_debidos(p_ahora timestamptz, p_limite integer)
RETURNS TABLE (comprobante_id uuid, tenant_id uuid, intentos smallint)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = fe, pg_temp AS $$
  SELECT r.comprobante_id, r.tenant_id, r.intentos
    FROM fe.reintento_envio r
   WHERE r.estado = 'PENDIENTE'
     AND r.proximo_intento_en <= p_ahora
   ORDER BY r.proximo_intento_en
   LIMIT p_limite;
$$;

-- La anticipación de 24 h es TR-CA-154; va fija aquí, como en el dominio (ANTICIPACION_ALERTA_HORAS).
CREATE FUNCTION fe.reintentos_por_alertar(p_ahora timestamptz, p_limite integer)
RETURNS TABLE (comprobante_id uuid, tenant_id uuid, intentos smallint)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = fe, pg_temp AS $$
  SELECT r.comprobante_id, r.tenant_id, r.intentos
    FROM fe.reintento_envio r
   WHERE r.estado = 'PENDIENTE'
     AND r.alertado_en IS NULL
     AND r.vence_envio_en - interval '24 hours' <= p_ahora
   ORDER BY r.vence_envio_en
   LIMIT p_limite;
$$;

-- Para los gauges fe.reintentos.pendientes y fe.reintentos.vencidos: solo cuentas, sin ids ni tenants.
CREATE FUNCTION fe.reintentos_conteo()
RETURNS TABLE (pendientes bigint, vencidos bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = fe, pg_temp AS $$
  SELECT count(*), count(*) FILTER (WHERE r.vencido)
    FROM fe.reintento_envio r
   WHERE r.estado = 'PENDIENTE';
$$;

ALTER FUNCTION fe.reintentos_debidos(timestamptz, integer) OWNER TO org_lector;
ALTER FUNCTION fe.reintentos_por_alertar(timestamptz, integer) OWNER TO org_lector;
ALTER FUNCTION fe.reintentos_conteo() OWNER TO org_lector;
REVOKE EXECUTE ON FUNCTION fe.reintentos_debidos(timestamptz, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fe.reintentos_por_alertar(timestamptz, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fe.reintentos_conteo() FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 4. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
-- ---------------------------------------------------------------------
REVOKE ALL ON fe.reintento_envio FROM PUBLIC;
REVOKE ALL ON FUNCTION fe.proteger_reintento_envio() FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON fe.reintento_envio TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON fe.reintento_envio FROM %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION fe.reintentos_debidos(timestamptz, integer) TO %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION fe.reintentos_por_alertar(timestamptz, integer) TO %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION fe.reintentos_conteo() TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON fe.reintento_envio FROM anon, authenticated;
    REVOKE ALL ON FUNCTION fe.proteger_reintento_envio() FROM anon, authenticated;
    REVOKE ALL ON FUNCTION fe.reintentos_debidos(timestamptz, integer) FROM anon, authenticated;
    REVOKE ALL ON FUNCTION fe.reintentos_por_alertar(timestamptz, integer) FROM anon, authenticated;
    REVOKE ALL ON FUNCTION fe.reintentos_conteo() FROM anon, authenticated;
  END IF;
END
$$;
