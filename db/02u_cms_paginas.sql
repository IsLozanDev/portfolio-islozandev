-- 02u · CMS TR-CMS: páginas por bloques con borrador, versiones y publicación (spec 84). PostgreSQL 16.
-- Reversible: rollback/02u_cms_paginas.sql.
-- Una página tiene como máximo un borrador y una versión PUBLICADA; las anteriores quedan ARCHIVADA. Despublicar no toca
-- cms.version_pagina: manda cms.pagina.estado. Los bloques van en JSON por versión, validados por la aplicación.

-- ---------------------------------------------------------------------
-- 1. Página. El slug es único por sitio (TR-RN-042) y queda fijo tras la primera publicación (lo controla la
--    aplicación). Una portada por sitio.
-- ---------------------------------------------------------------------
CREATE TABLE cms.pagina (
  id                      uuid PRIMARY KEY,
  tenant_id               uuid NOT NULL REFERENCES org.tenant(id),
  sitio_id                uuid NOT NULL REFERENCES cms.sitio(id),
  slug                    varchar(80) NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  estado                  varchar(12) NOT NULL CHECK (estado IN ('BORRADOR','PUBLICADA','DESPUBLICADA')),
  es_portada              boolean NOT NULL DEFAULT false,
  version_publicada       integer,
  primera_publicacion_en  timestamptz,
  publicada_en            timestamptz,
  version                 integer NOT NULL DEFAULT 1,
  creado_en               timestamptz NOT NULL,
  creado_por              uuid NOT NULL,
  actualizado_en          timestamptz NOT NULL,
  actualizado_por         uuid NOT NULL,
  UNIQUE (sitio_id, slug)
);

CREATE UNIQUE INDEX pagina_portada ON cms.pagina (sitio_id) WHERE es_portada;

-- ---------------------------------------------------------------------
-- 2. Versión de una página. bloques = [{ id, tipo, contenido }] en el orden en que se muestran.
-- ---------------------------------------------------------------------
CREATE TABLE cms.version_pagina (
  id              uuid PRIMARY KEY,
  tenant_id       uuid NOT NULL REFERENCES org.tenant(id),
  pagina_id       uuid NOT NULL REFERENCES cms.pagina(id) ON DELETE CASCADE,
  numero          integer NOT NULL,
  estado          varchar(10) NOT NULL CHECK (estado IN ('BORRADOR','PUBLICADA','ARCHIVADA')),
  titulo          varchar(120) NOT NULL,
  bloques         jsonb NOT NULL DEFAULT '[]',
  creado_en       timestamptz NOT NULL,
  creado_por      uuid NOT NULL,
  actualizado_en  timestamptz NOT NULL,
  actualizado_por uuid NOT NULL,
  publicada_en    timestamptz,
  publicada_por   uuid,
  UNIQUE (pagina_id, numero)
);

CREATE UNIQUE INDEX version_borrador_unico  ON cms.version_pagina (pagina_id) WHERE estado = 'BORRADOR';
CREATE UNIQUE INDEX version_publicada_unica ON cms.version_pagina (pagina_id) WHERE estado = 'PUBLICADA';

-- ---------------------------------------------------------------------
-- 3. RLS, con el patrón de 02m_cms. El DELETE se acota por política: solo páginas nunca publicadas y solo versiones
--    BORRADOR o ARCHIVADA. La versión PUBLICADA no se borra.
-- ---------------------------------------------------------------------
ALTER TABLE cms.pagina         ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms.pagina         FORCE ROW LEVEL SECURITY;
ALTER TABLE cms.version_pagina ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms.version_pagina FORCE ROW LEVEL SECURITY;

CREATE POLICY pagina_select ON cms.pagina FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY pagina_insert ON cms.pagina FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY pagina_update ON cms.pagina FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY pagina_delete ON cms.pagina FOR DELETE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND primera_publicacion_en IS NULL);

CREATE POLICY version_pagina_select ON cms.version_pagina FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY version_pagina_insert ON cms.version_pagina FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY version_pagina_update ON cms.version_pagina FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY version_pagina_delete ON cms.version_pagina FOR DELETE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND estado IN ('BORRADOR','ARCHIVADA'));

-- ---------------------------------------------------------------------
-- 4. Imágenes de los bloques en TR-ARC. 01m_arc.sql le quitó INSERT sobre arc.categoria al rol que migra: se le
--    devuelve solo para sembrarla (patrón de 01y, 02m, 02q y 02s).
-- ---------------------------------------------------------------------
DO $$
BEGIN
  EXECUTE format('GRANT INSERT ON arc.categoria TO %I', current_user);
  INSERT INTO arc.categoria (codigo, mimes_permitidos, tamano_max_bytes, sensible)
  VALUES ('CMS_IMAGEN', ARRAY['image/jpeg', 'image/png', 'image/webp'], 2097152, false);
  EXECUTE format('REVOKE INSERT ON arc.categoria FROM %I', current_user);
END
$$;

-- ---------------------------------------------------------------------
-- 5. Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres). DELETE sí, acotado por las
--    políticas de arriba; TRUNCATE no.
-- ---------------------------------------------------------------------
REVOKE ALL ON cms.pagina, cms.version_pagina FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON cms.pagina, cms.version_pagina TO %I', current_user);
  EXECUTE format('REVOKE TRUNCATE ON cms.pagina, cms.version_pagina FROM %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON cms.pagina, cms.version_pagina FROM anon, authenticated;
  END IF;
END
$$;
