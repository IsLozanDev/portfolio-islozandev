-- 02e · Facturación electrónica TR-FE: entregas del comprobante al adquirente (spec 59). PostgreSQL 16.
-- Reversible: rollback/02e_fe_entrega.sql.
-- Un registro por entrega, automática (cpe.aceptado) o manual (reenvío), con el mensaje de TR-NOT que la lleva.
-- mensaje_id no lleva FK hacia ntf (TR-RNF-119). destino_hash es el hash de NOT: el correo en claro no sale de ntf
-- (TR-RNF-026). El monitor (spec 57) lee desde aquí; el estado del correo sigue en ntf.mensaje.

CREATE TABLE fe.entrega (
  id              uuid        PRIMARY KEY,
  tenant_id       uuid        NOT NULL,
  comprobante_id  uuid        NOT NULL REFERENCES fe.comprobante (id),
  mensaje_id      uuid        NOT NULL,
  origen          varchar(10) NOT NULL CHECK (origen IN ('AUTOMATICA','MANUAL')),
  destino_hash    varchar(80) NOT NULL,
  con_xml         boolean     NOT NULL,
  solicitado_por  uuid,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_entrega_mensaje UNIQUE (tenant_id, mensaje_id)
);
CREATE INDEX ix_entrega_comprobante ON fe.entrega (tenant_id, comprobante_id);

-- fe.entrega es un registro: no se cambia ni se borra.
CREATE FUNCTION fe.proteger_entrega() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'La entrega es un registro: % sobre fe.entrega no está permitido', TG_OP
    USING ERRCODE = 'restrict_violation';
END
$$;

CREATE TRIGGER tg_proteger_entrega BEFORE UPDATE OR DELETE ON fe.entrega
  FOR EACH ROW EXECUTE FUNCTION fe.proteger_entrega();

-- RLS, como fe.envio (01x). Sin UPDATE ni DELETE.
ALTER TABLE fe.entrega ENABLE ROW LEVEL SECURITY;
ALTER TABLE fe.entrega FORCE ROW LEVEL SECURITY;

CREATE POLICY entrega_select ON fe.entrega FOR SELECT
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY entrega_insert ON fe.entrega FOR INSERT
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Privilegios: el rol de la aplicación es el que corre la migración (en dev, postgres).
REVOKE ALL ON fe.entrega FROM PUBLIC;
REVOKE ALL ON FUNCTION fe.proteger_entrega() FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON fe.entrega TO %I', current_user);
  EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON fe.entrega FROM %I', current_user);
END
$$;

-- Regla 8: no se expone por la Data API. En PostgreSQL plano (CI) los roles de Supabase no existen.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON fe.entrega FROM anon, authenticated;
    REVOKE ALL ON FUNCTION fe.proteger_entrega() FROM anon, authenticated;
  END IF;
END
$$;
