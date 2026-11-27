-- 01z · Facturación electrónica TR-FE: representación impresa guardada en ARC (spec 53). PostgreSQL 16.
-- Reversible: rollback/01z_fe_representacion.sql.
-- Una fila por comprobante y formato con el PDF guardado en ARC y su huella (SHA-256 del estado impreso, el hash y
-- la versión de la plantilla). Va aparte de fe.comprobante: el trigger del 52 congela el comprobante en estado final,
-- y la representación cambia después (llega el hash, queda ANULADO). archivo_id no lleva FK hacia arc (TR-RNF-119).

CREATE TABLE fe.representacion (
  tenant_id       uuid        NOT NULL,
  comprobante_id  uuid        NOT NULL,
  formato         varchar(8)  NOT NULL CHECK (formato IN ('A4','TICKET80')),
  huella          char(64)    NOT NULL CHECK (huella ~ '^[0-9a-f]{64}$'),
  archivo_id      uuid        NOT NULL,
  generado_en     timestamptz NOT NULL DEFAULT now(),
  version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  PRIMARY KEY (tenant_id, comprobante_id, formato),
  CONSTRAINT fk_representacion_comprobante FOREIGN KEY (comprobante_id) REFERENCES fe.comprobante (id)
);

-- RLS, como 01u. Sin DELETE: la fila se reemplaza.
ALTER TABLE fe.representacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE fe.representacion FORCE ROW LEVEL SECURITY;

CREATE POLICY representacion_select ON fe.representacion FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY representacion_insert ON fe.representacion FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY representacion_update ON fe.representacion FOR UPDATE
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
REVOKE ALL ON fe.representacion FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON fe.representacion TO %I', current_user);
  EXECUTE format('REVOKE DELETE, TRUNCATE ON fe.representacion FROM %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON fe.representacion FROM anon, authenticated;
  END IF;
END
$$;
