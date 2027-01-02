-- 03j · Agentes locales TR-EDGE: enrolamiento con código de un solo uso (spec 132, TR-RF-134). PostgreSQL 16.
-- Reversible: rollback/03j_edge.sql. «En línea» no se guarda aquí: vive en Redis y se calcula al consultar.

CREATE SCHEMA edge;

-- ---------------------------------------------------------------------
-- 1. Agente: un equipo de una sucursal con su llave pública. Se revoca por estado, no se borra.
-- ---------------------------------------------------------------------
CREATE TABLE edge.agente (
  id                  uuid         PRIMARY KEY,
  tenant_id           uuid         NOT NULL,
  sucursal_id         uuid         NOT NULL,
  nombre_equipo       varchar(60)  NOT NULL CHECK (char_length(nombre_equipo) >= 1),
  sistema_operativo   varchar(80)  NOT NULL,
  version_agente      varchar(20)  NOT NULL,
  llave_publica       jsonb        NOT NULL,         -- JWK EC P-256, sin la parte privada
  huella_llave        char(43)     NOT NULL UNIQUE,  -- huella JWK (RFC 7638) en base64url
  enrolado_en         timestamptz  NOT NULL,
  ultima_conexion_en  timestamptz  NULL,
  revocado_en         timestamptz  NULL,
  revocado_por        uuid         NULL,
  version             bigint       NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, sucursal_id) REFERENCES org.sucursal (tenant_id, id),
  CHECK (NOT llave_publica ? 'd'),
  CHECK ((revocado_en IS NULL) = (revocado_por IS NULL))
);
CREATE INDEX ix_agente_sucursal ON edge.agente (tenant_id, sucursal_id, enrolado_en DESC);

-- ---------------------------------------------------------------------
-- 2. Código de activación: solo su hash. Abierto, usado o anulado; el vencimiento se compara al canjear.
-- ---------------------------------------------------------------------
CREATE TABLE edge.codigo_activacion (
  id            uuid         PRIMARY KEY,
  tenant_id     uuid         NOT NULL,
  sucursal_id   uuid         NOT NULL,
  codigo_hash   char(64)     NOT NULL UNIQUE,        -- SHA-256 en hexadecimal
  generado_por  uuid         NOT NULL,
  generado_en   timestamptz  NOT NULL,
  vence_en      timestamptz  NOT NULL,
  usado_en      timestamptz  NULL,
  agente_id     uuid         NULL,
  anulado_en    timestamptz  NULL,
  FOREIGN KEY (tenant_id, sucursal_id) REFERENCES org.sucursal (tenant_id, id),
  FOREIGN KEY (tenant_id, agente_id) REFERENCES edge.agente (tenant_id, id),
  CHECK ((usado_en IS NULL) = (agente_id IS NULL)),
  CHECK (usado_en IS NULL OR anulado_en IS NULL)
);
-- Un solo código abierto por sucursal.
CREATE UNIQUE INDEX ux_codigo_abierto ON edge.codigo_activacion (tenant_id, sucursal_id)
  WHERE usado_en IS NULL AND anulado_en IS NULL;

-- ---------------------------------------------------------------------
-- 3. RLS forzada por tenant (TR-RNF-010). Sin política de DELETE.
-- ---------------------------------------------------------------------
ALTER TABLE edge.agente            ENABLE ROW LEVEL SECURITY;
ALTER TABLE edge.agente            FORCE ROW LEVEL SECURITY;
ALTER TABLE edge.codigo_activacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE edge.codigo_activacion FORCE ROW LEVEL SECURITY;

CREATE POLICY agente_select ON edge.agente FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY agente_insert ON edge.agente FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY agente_update ON edge.agente FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY codigo_select ON edge.codigo_activacion FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY codigo_insert ON edge.codigo_activacion FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY codigo_update ON edge.codigo_activacion FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 4. Lecturas sin contexto de tenant: el equipo que canjea o se conecta todavía no lo tiene. Dueño org_lector
--    (spec 12), sin login ni BYPASSRLS, con una política de lectura propia (patrón de 02m_cms). Solo leen.
--    «Opera»: tenant en PRUEBA o ACTIVO y sucursal activa.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE format('GRANT org_lector TO %I', current_user);
END
$$;
-- CREATE: lo exige ALTER FUNCTION ... OWNER TO sobre funciones del esquema.
GRANT USAGE, CREATE ON SCHEMA edge TO org_lector;
GRANT SELECT ON edge.agente, edge.codigo_activacion TO org_lector;
CREATE POLICY agente_lector ON edge.agente            FOR SELECT TO org_lector USING (true);
CREATE POLICY codigo_lector ON edge.codigo_activacion FOR SELECT TO org_lector USING (true);

CREATE FUNCTION edge.codigo_por_hash(p_hash text)
RETURNS TABLE (codigo_id uuid, tenant_id uuid, sucursal_id uuid, opera boolean)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, c.tenant_id, c.sucursal_id, t.estado IN ('PRUEBA', 'ACTIVO') AND s.activo
    FROM edge.codigo_activacion c
    JOIN org.tenant t ON t.id = c.tenant_id
    JOIN org.sucursal s ON s.id = c.sucursal_id AND s.tenant_id = c.tenant_id
   WHERE c.codigo_hash = p_hash;
$$;

CREATE FUNCTION edge.agente_para_conexion(p_agente uuid)
RETURNS TABLE (tenant_id uuid, sucursal_id uuid, llave_publica jsonb, revocado boolean, opera boolean)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.tenant_id, a.sucursal_id, a.llave_publica, a.revocado_en IS NOT NULL,
         t.estado IN ('PRUEBA', 'ACTIVO') AND s.activo
    FROM edge.agente a
    JOIN org.tenant t ON t.id = a.tenant_id
    JOIN org.sucursal s ON s.id = a.sucursal_id AND s.tenant_id = a.tenant_id
   WHERE a.id = p_agente;
$$;

ALTER FUNCTION edge.codigo_por_hash(text) OWNER TO org_lector;
ALTER FUNCTION edge.agente_para_conexion(uuid) OWNER TO org_lector;
REVOKE EXECUTE ON FUNCTION edge.codigo_por_hash(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION edge.agente_para_conexion(uuid) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 5. Privilegios. El rol de la aplicación es el que corre la migración y el único que ejecuta las dos funciones.
-- ---------------------------------------------------------------------
REVOKE ALL ON SCHEMA edge FROM PUBLIC;
REVOKE ALL ON edge.agente, edge.codigo_activacion FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA edge TO %I', current_user);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON edge.agente, edge.codigo_activacion TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON edge.agente, edge.codigo_activacion FROM %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION edge.codigo_por_hash(text) TO %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION edge.agente_para_conexion(uuid) TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA edge FROM anon, authenticated;
    REVOKE ALL ON edge.agente, edge.codigo_activacion FROM anon, authenticated;
    REVOKE ALL ON FUNCTION edge.codigo_por_hash(text) FROM anon, authenticated;
    REVOKE ALL ON FUNCTION edge.agente_para_conexion(uuid) FROM anon, authenticated;
  END IF;
END
$$;
