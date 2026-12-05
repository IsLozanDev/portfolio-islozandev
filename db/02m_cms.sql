-- 02m · CMS TR-CMS: sitio público por producto, dominios y marca (spec 83). PostgreSQL 16. Reversible: rollback/02m_cms.sql.
-- Un sitio por tenant y producto. Su subdominio de la plataforma nace ACTIVO; el dominio propio pasa por
-- PENDIENTE_DNS → VERIFICADO → ACTIVO y solo ACTIVO resuelve (TR-RN-042). logo_archivo_id y favicon_archivo_id no
-- llevan FK hacia arc (TR-RNF-119): CMS los valida por su puerto de archivos.

CREATE SCHEMA cms;

-- ---------------------------------------------------------------------
-- 1. Sitio. El subdominio es único en toda la plataforma, no por dominio base.
-- ---------------------------------------------------------------------
CREATE TABLE cms.sitio (
  id                  uuid PRIMARY KEY,
  tenant_id           uuid NOT NULL REFERENCES org.tenant(id),
  producto_codigo     varchar(10) NOT NULL,
  subdominio          varchar(40) NOT NULL UNIQUE,
  idioma              varchar(5)  NOT NULL DEFAULT 'es-PE',
  logo_archivo_id     uuid,
  favicon_archivo_id  uuid,
  color_primario      char(7) NOT NULL CHECK (color_primario ~ '^#[0-9a-f]{6}$'),
  color_secundario    char(7) NOT NULL CHECK (color_secundario ~ '^#[0-9a-f]{6}$'),
  tipografia          varchar(30) NOT NULL,
  activo              boolean NOT NULL DEFAULT true,
  version             integer NOT NULL DEFAULT 1,
  creado_en           timestamptz NOT NULL,
  creado_por          uuid NOT NULL,
  actualizado_en      timestamptz NOT NULL,
  actualizado_por     uuid NOT NULL,
  UNIQUE (tenant_id, producto_codigo)
);

-- ---------------------------------------------------------------------
-- 2. Dominio. Se retira por estado, no se borra: el host retirado queda libre para otro sitio.
--    registros_dns = [{ tipo, nombre, valor }] que el cliente debe crear en su DNS.
-- ---------------------------------------------------------------------
CREATE TABLE cms.dominio (
  id                     uuid PRIMARY KEY,
  tenant_id              uuid NOT NULL REFERENCES org.tenant(id),
  sitio_id               uuid NOT NULL REFERENCES cms.sitio(id),
  host                   varchar(253) NOT NULL,
  tipo                   varchar(10) NOT NULL CHECK (tipo IN ('SUBDOMINIO','PROPIO')),
  estado                 varchar(13) NOT NULL CHECK (estado IN ('PENDIENTE_DNS','VERIFICADO','ACTIVO','ERROR','RETIRADO')),
  registros_dns          jsonb NOT NULL DEFAULT '[]',
  verificacion_desde     timestamptz,
  ultima_verificacion_en timestamptz,
  verificado_en          timestamptz,
  activado_en            timestamptz,
  ultimo_error           varchar(300),
  version                integer NOT NULL DEFAULT 1,
  creado_en              timestamptz NOT NULL,
  actualizado_en         timestamptz NOT NULL
);

CREATE UNIQUE INDEX dominio_host_vigente ON cms.dominio (host) WHERE estado <> 'RETIRADO';
CREATE UNIQUE INDEX dominio_propio_vigente ON cms.dominio (sitio_id) WHERE tipo = 'PROPIO' AND estado <> 'RETIRADO';
CREATE INDEX dominio_por_verificar ON cms.dominio (estado) WHERE estado IN ('PENDIENTE_DNS','VERIFICADO');

-- ---------------------------------------------------------------------
-- 3. RLS. app.tenant_id queda en '' tras el primer SET LOCAL de la conexión: NULLIF evita el error de cast.
--    Sin política de DELETE.
-- ---------------------------------------------------------------------
ALTER TABLE cms.sitio   ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms.sitio   FORCE ROW LEVEL SECURITY;
ALTER TABLE cms.dominio ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms.dominio FORCE ROW LEVEL SECURITY;

CREATE POLICY sitio_select ON cms.sitio FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY sitio_insert ON cms.sitio FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY sitio_update ON cms.sitio FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

CREATE POLICY dominio_select ON cms.dominio FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY dominio_insert ON cms.dominio FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY dominio_update ON cms.dominio FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------
-- 4. Lecturas sin contexto de tenant. Dueño org_lector (spec 12): sin login ni BYPASSRLS, con una política de
--    lectura propia (patrón de seg.usuario_para_ingreso, 18b).
--    sitio_por_host: resolución pública; solo un dominio ACTIVO de un sitio activo.
--    dominios_por_verificar: ids para el worker; cada dominio se procesa después con la RLS de su tenant.
--    subdominio_ocupado: el subdominio es único en toda la plataforma; la RLS solo deja ver los del tenant.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE format('GRANT org_lector TO %I', current_user);
END
$$;
-- CREATE: lo exige ALTER FUNCTION ... OWNER TO sobre funciones del esquema.
GRANT USAGE, CREATE ON SCHEMA cms TO org_lector;
GRANT SELECT ON cms.sitio, cms.dominio TO org_lector;
CREATE POLICY sitio_lector   ON cms.sitio   FOR SELECT TO org_lector USING (true);
CREATE POLICY dominio_lector ON cms.dominio FOR SELECT TO org_lector USING (true);

CREATE FUNCTION cms.sitio_por_host(p_host text)
RETURNS TABLE (tenant_id uuid, sitio_id uuid, producto_codigo varchar, host varchar, idioma varchar,
               color_primario varchar, color_secundario varchar, tipografia varchar,
               logo_archivo_id uuid, favicon_archivo_id uuid)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.tenant_id, s.id, s.producto_codigo, d.host, s.idioma,
         s.color_primario::varchar, s.color_secundario::varchar, s.tipografia,
         s.logo_archivo_id, s.favicon_archivo_id
    FROM cms.dominio d
    JOIN cms.sitio s ON s.id = d.sitio_id AND s.tenant_id = d.tenant_id
   WHERE d.host = lower(btrim(p_host))
     AND d.estado = 'ACTIVO'
     AND s.activo;
$$;

CREATE FUNCTION cms.dominios_por_verificar()
RETURNS TABLE (id uuid, tenant_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT d.id, d.tenant_id
    FROM cms.dominio d
   WHERE d.estado IN ('PENDIENTE_DNS', 'VERIFICADO')
   ORDER BY d.creado_en, d.id;
$$;

CREATE FUNCTION cms.subdominio_ocupado(p_subdominio text)
RETURNS boolean
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM cms.sitio s WHERE s.subdominio = p_subdominio);
$$;

ALTER FUNCTION cms.sitio_por_host(text) OWNER TO org_lector;
ALTER FUNCTION cms.dominios_por_verificar() OWNER TO org_lector;
ALTER FUNCTION cms.subdominio_ocupado(text) OWNER TO org_lector;
REVOKE EXECUTE ON FUNCTION cms.sitio_por_host(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION cms.dominios_por_verificar() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION cms.subdominio_ocupado(text) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 5. Logo y favicon del sitio en TR-ARC. 01m_arc.sql le quitó INSERT sobre arc.categoria al rol que migra: se le
--    devuelve solo para sembrarlas (patrón de 01y).
-- ---------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE format('GRANT INSERT ON arc.categoria TO %I', current_user);
  INSERT INTO arc.categoria (codigo, mimes_permitidos, tamano_max_bytes, sensible) VALUES
    ('CMS_LOGO', ARRAY['image/svg+xml', 'image/png'], 1048576, false),
    ('CMS_FAVICON', ARRAY['image/png', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/svg+xml'], 262144, false);
  EXECUTE format('REVOKE INSERT ON arc.categoria FROM %I', current_user);
END
$$;

-- ---------------------------------------------------------------------
-- 6. Privilegios. El rol de la aplicación es el que corre la migración (en dev, postgres: el mismo de la api y
--    del worker), y es el único que ejecuta las tres funciones. Sin DELETE: el dominio se retira por estado.
-- ---------------------------------------------------------------------
REVOKE ALL ON SCHEMA cms FROM PUBLIC;
REVOKE ALL ON cms.sitio, cms.dominio FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA cms TO %I', current_user);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON cms.sitio, cms.dominio TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON cms.sitio, cms.dominio FROM %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION cms.sitio_por_host(text) TO %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION cms.dominios_por_verificar() TO %I', current_user);
  EXECUTE format('GRANT EXECUTE ON FUNCTION cms.subdominio_ocupado(text) TO %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA cms FROM anon, authenticated;
    REVOKE ALL ON cms.sitio, cms.dominio FROM anon, authenticated;
    REVOKE ALL ON FUNCTION cms.sitio_por_host(text) FROM anon, authenticated;
    REVOKE ALL ON FUNCTION cms.dominios_por_verificar() FROM anon, authenticated;
    REVOKE ALL ON FUNCTION cms.subdominio_ocupado(text) FROM anon, authenticated;
  END IF;
END
$$;
